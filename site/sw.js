// unomarchy's service worker: makes the system image arrive fast and stay in the browser.
//
// The machine reads its image in small byte ranges, hundreds of them in a row during a start. Far
// from the server each one costs a round trip. So a "boot pack" is built with the image: the chunks
// a start reads, in the order it reads them. This worker fetches the pack in one streaming request,
// answers the machine's range requests out of it as the bytes arrive, and keeps it (and any other
// chunk fetched later) in Cache Storage, so a return visit reads the system from this computer.
// If anything here fails, requests simply go to the network as they would without it.
const CHUNK = 262144, SEG = 16;                      // image chunk size (unkernel's default), chunks per stored segment
const PACK_MAGIC = "UNOPACK1";
const cacheName = (image) => `unomarchy-image-${image}`;
const packs = new Map();                             // image name -> pack state

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
// The page says which image is current; caches of older images are dropped.
self.addEventListener("message", (e) => { const d = e.data || {};
  if (d.type === "image") e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith("unomarchy-image-") && k !== cacheName(d.image)) await caches.delete(k); pack(d.image, d.fast); })());
  if (d.type === "more") e.waitUntil(more(d.image).catch(() => {}));
  if (d.type === "stats") e.source?.postMessage({ type: "stats", stats: Object.fromEntries([...packs].map(([k, p]) => [k, { state: p.state, chunks: p.index?.size || 0, arrived: p.arrived, fromPack: p.fromPack, fromCache: p.fromCache, fromNetwork: p.fromNetwork, networkBytes: p.networkBytes }])) }); });

// The second pack: what the browser inside reads when it first opens. The page asks for it once the
// desktop is up; its chunks go where chunks fetched one by one are kept, so serve() finds them.
async function more(image) {
  const cache = await caches.open(cacheName(image)), done = `/__more/${image}/done`; if (await cache.match(done)) return;
  const res = await fetch(`/${image.replace(/\.erofs$/, ".more.pack")}`); if (!res.ok || !res.body) return;
  const reader = res.body.getReader(); let buf = new Uint8Array(0), idx = null, at = 0;
  for (;;) { const { done: end, value } = await reader.read(); if (end) break;
    const b = new Uint8Array(buf.length + value.length); b.set(buf); b.set(value, buf.length); buf = b;
    if (!idx) { if (buf.length < 16) continue; if (new TextDecoder().decode(buf.subarray(0, 8)) !== PACK_MAGIC) return; const dv = new DataView(buf.buffer, buf.byteOffset), count = dv.getUint32(12, true);
      if (dv.getUint32(8, true) !== CHUNK) return; if (buf.length < 16 + 4 * count) continue; idx = new Uint32Array(buf.slice(16, 16 + 4 * count).buffer); buf = buf.subarray(16 + 4 * count); }
    while (idx && at < idx.length && buf.length >= CHUNK) { await cache.put(`/__chunk/${image}/${idx[at++]}`, new Response(buf.slice(0, CHUNK))); buf = buf.subarray(CHUNK); } }
  if (idx && at === idx.length) await cache.put(done, new Response("1"));
}

// A pack is named by its image and, for the fast page (the image address carries ?pack=fast), by that:
// a start there reads far less, so it has a pack of its own (<image>.fast.pack).
function pack(image, fast) {
  const id = fast ? image + "~fast" : image; let p = packs.get(id); if (p) return p;
  p = { image, id, base: `/__pack/${id}`, file: image.replace(/\.erofs$/, fast ? ".fast.pack" : ".pack"), state: "starting", index: null, arrived: 0, total: 0, segs: new Map(), waiters: [], fromPack: 0, fromCache: 0, fromNetwork: 0, networkBytes: 0, cache: null, ready: null };
  packs.set(id, p); p.ready = load(p).catch((e) => { p.state = "failed"; p.error = String(e); wake(p); });
  return p;
}
const wake = (p) => { const w = p.waiters; p.waiters = []; for (const f of w) f(); };

// Bring the pack in: from Cache Storage if a visit before this one stored it, else from the network.
async function load(p) {
  p.cache = await caches.open(cacheName(p.image));
  // A browser that already keeps the whole start's pack reads from that one: it holds these chunks too.
  if (p.id !== p.image && await p.cache.match(`/__pack/${p.image}/index`)) p.base = `/__pack/${p.image}`;
  const kept = await p.cache.match(`${p.base}/index`);
  if (kept) { const idx = new Uint32Array(await kept.arrayBuffer()); p.index = new Map(); idx.forEach((c, i) => p.index.set(c, i)); p.total = idx.length; p.arrived = idx.length; p.state = "stored"; wake(p); return; }
  const res = await fetch(`/${p.file}`); if (!res.ok || !res.body) throw new Error(`pack: HTTP ${res.status}`);
  const reader = res.body.getReader(); let buf = new Uint8Array(0);
  const need = async (n) => { while (buf.length < n) { const { done, value } = await reader.read(); if (done) throw new Error("pack ended early"); const b = new Uint8Array(buf.length + value.length); b.set(buf); b.set(value, buf.length); buf = b; } };
  await need(16); if (new TextDecoder().decode(buf.subarray(0, 8)) !== PACK_MAGIC) throw new Error("not a pack");
  const dv = new DataView(buf.buffer, buf.byteOffset); if (dv.getUint32(8, true) !== CHUNK) throw new Error("pack of another chunk size"); const count = dv.getUint32(12, true);
  await need(16 + 4 * count); const idx = new Uint32Array(buf.slice(16, 16 + 4 * count).buffer); buf = buf.subarray(16 + 4 * count);
  p.index = new Map(); idx.forEach((c, i) => p.index.set(c, i)); p.total = count; p.state = "arriving"; wake(p);
  // Make each complete chunk readable before waking range requests. The cache
  // stores larger segments, so the current segment may still be filling up.
  let stored = true;
  const take = async (bytes) => {
    while (bytes.length) {
      if (p.arrived >= count) throw new Error("extra pack data");
      const seg = Math.floor(p.arrived / SEG);
      const pending = p.pending ??= { seg, data: new Uint8Array(Math.min(SEG, count - p.arrived) * CHUNK), have: 0 };
      const n = Math.min(bytes.length, pending.data.length - pending.have);
      pending.data.set(bytes.subarray(0, n), pending.have);
      pending.have += n;
      bytes = bytes.subarray(n);
      const arrived = seg * SEG + Math.floor(pending.have / CHUNK);
      if (arrived === p.arrived) continue;
      p.arrived = arrived;
      wake(p);
      if (pending.have < pending.data.length) continue;
      const blob = new Blob([pending.data]);
      p.segs.set(seg, blob);
      p.pending = null;
      if (stored) try { await p.cache.put(`${p.base}/seg/${seg}`, new Response(blob)); } catch { stored = false; }
    }
  };
  if (buf.length) await take(buf);
  for (;;) { const { done, value } = await reader.read(); if (done) break; await take(value); }
  if (p.arrived !== count) throw new Error("pack ended early");
  if (stored) { try { await p.cache.put(`${p.base}/index`, new Response(idx)); p.state = "stored"; } catch { p.state = "memory"; } } else p.state = "memory";
  if (p.state === "stored") p.segs.clear();   // read from the cache from now on; free the memory
  wake(p);
}
// The bytes of pack position i (waits until they have arrived), or null if they cannot be had.
async function fromPack(p, i) {
  while (p.arrived <= i && (p.state === "arriving")) await new Promise((r) => p.waiters.push(r));
  if (p.arrived <= i) return null;
  const s = Math.floor(i / SEG); let blob = p.segs.get(s);
  if (p.pending?.seg === s) {
    const start = (i % SEG) * CHUNK;
    return new Blob([p.pending.data.subarray(start, start + CHUNK)]);
  }
  if (!blob) { const r = await p.cache.match(`${p.base}/seg/${s}`); if (!r) return null; blob = await r.blob(); if (p.segs.size < 12) p.segs.set(s, blob); else { p.segs.delete(p.segs.keys().next().value); p.segs.set(s, blob); } }
  return blob.slice((i % SEG) * CHUNK, (i % SEG + 1) * CHUNK);
}

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url), range = /^bytes=(\d+)-(\d+)$/.exec(e.request.headers.get("range") || "");
  if (url.origin !== location.origin || e.request.method !== "GET" || !range || !/^\/[\w.-]+\.erofs$/.test(url.pathname)) return;
  e.respondWith(serve(e.request, url.pathname.slice(1), +range[1], +range[2], url.searchParams.get("pack") === "fast").catch(() => fetch(e.request)));
});
async function serve(request, image, a, b, fast) {
  const p = pack(image, fast); if (!p.index && p.state !== "failed") await new Promise((r) => p.waiters.push(r));
  if (!p.index) return fetch(request);
  const first = Math.floor(a / CHUNK), last = Math.floor(b / CHUNK), out = new Array(last - first + 1); let total = 0;
  // Chunks this request covers: from the pack, from chunks kept earlier, else from the network in runs.
  const missing = [];
  await Promise.all(out.fill(null).map(async (_, k) => { const c = first + k, i = p.index.get(c);
    if (i !== undefined) { const blob = await fromPack(p, i); if (blob) { out[k] = blob; p.fromPack++; return; } }
    const r = await p.cache.match(`/__chunk/${image}/${c}`); if (r) { out[k] = await r.blob(); p.fromCache++; return; }
    missing.push(k); }));
  missing.sort((x, y) => x - y);
  for (let m = 0; m < missing.length;) { let n = m; while (n + 1 < missing.length && missing[n + 1] === missing[n] + 1) n++;
    const from = (first + missing[m]) * CHUNK, to = (first + missing[n] + 1) * CHUNK - 1;
    const r = await fetch(request.url, { headers: { range: `bytes=${from}-${to}` } }); if (r.status !== 206) throw new Error(`range: HTTP ${r.status}`);
    const size = +(/\/(\d+)\s*$/.exec(r.headers.get("content-range") || "")?.[1] || 0); if (size) total = size;
    const blob = await r.blob(); p.fromNetwork += n - m + 1; p.networkBytes += blob.size;
    for (let k = m; k <= n; k++) { const piece = blob.slice((k - m) * CHUNK, (k - m + 1) * CHUNK); out[missing[k]] = piece; p.cache.put(`/__chunk/${image}/${first + missing[k]}`, new Response(piece)).catch(() => {}); }
    m = n + 1; }
  if (!total) total = p.size || (p.size = await sizeOf(request.url));
  const whole = new Blob(out), body = whole.slice(a - first * CHUNK, b - first * CHUNK + 1);
  return new Response(body, { status: 206, headers: { "content-type": "application/octet-stream", "content-range": `bytes ${a}-${a + body.size - 1}/${total}`, "content-length": String(body.size), "accept-ranges": "bytes", "cross-origin-resource-policy": "same-origin" } });
}
async function sizeOf(url) { const r = await fetch(url, { method: "HEAD" }); return +(r.headers.get("content-length") || 0); }
