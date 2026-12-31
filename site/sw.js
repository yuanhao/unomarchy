// unomarchy's service worker: makes the system image arrive fast and stay in the browser.
//
// The machine reads its image in small byte ranges, hundreds of them in a row during a start. Far
// from the server each one costs a round trip. So a "boot pack" is built with the image: the chunks
// a start reads, in the order it reads them. This worker fetches the pack in one streaming request,
// answers the machine's range requests out of it as the bytes arrive, and keeps it (and any other
// chunk fetched later) in Cache Storage, so a return visit reads the system from this computer.
// If anything here fails, requests simply go to the network as they would without it.
const CHUNK = 262144, SEG = 16;                      // image chunk size (unkernel's default), chunks per stored segment
const STREAM_SEGMENTS = 4, REPLAY_SEGMENTS = 12;   // 4 MiB each, in addition to the segment being filled
const SMALL = 65536; // compact desktop and standalone apps read one quarter as much per random miss
const PACK_MAGIC = "UNOPACK1";
const cacheName = (image) => `unomarchy-image-${image}`;
const packs = new Map();                             // image name -> pack state

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
// The page says which image is current; caches of older images are dropped.
self.addEventListener("message", (e) => { const d = e.data || {};
  if (d.type === "supportsSolo") e.ports[0]?.postMessage("solo");
  if (d.type === "image") {
    // Select the pack before the first range request, even while old caches are being cleared.
    const p = pack(d.image, d.fast, d.compact ? "compact" : "");
    e.waitUntil(Promise.all([p.ready, (async () => {
      for (const k of await caches.keys()) if (k.startsWith("unomarchy-image-") && k !== cacheName(d.image)) await caches.delete(k);
    })()]));
  }
  if (d.type === "more") e.waitUntil(more(d.image).catch(() => {}));
  if (d.type === "stats") e.source?.postMessage({ type: "stats", stats: Object.fromEntries([...packs].map(([k, p]) => [k, { state: p.state, chunkSize: p.chunk, chunks: p.index?.size || 0, arrived: p.arrived, fromPack: p.fromPack, fromCache: p.fromCache, fromNetwork: p.fromNetwork, networkBytes: p.networkBytes }])) }); });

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
function pack(image, fast, kind = "") {
  const id = kind === "solo" ? image + "~solo" : fast ? image + "~fast" : image;
  let p = packs.get(id); if (p) return p;
  const mode = kind === "solo" ? "solo" : fast ? (kind === "compact" ? "compact" : "fast") : "";
  p = { image, id, mode, state: "starting", index: null, arrived: 0, total: 0, segs: new Map(), reads: new Map(), waiters: [], fromPack: 0, fromCache: 0, fromNetwork: 0, networkBytes: 0, cache: null, ready: null };
  packs.set(id, p); p.ready = load(p).catch((e) => { p.state = "failed"; p.error = String(e); wake(p); });
  return p;
}
const wake = (p) => { const w = p.waiters; p.waiters = []; for (const f of w) f(); };

// Keep a small window even if storage is full. Older segments can be read
// from disk, or requested as ordinary image ranges if they were never saved.
function rememberSegment(p, number, blob) {
  p.segs.set(number, blob);
  const limit = p.state === "stored" ? REPLAY_SEGMENTS : STREAM_SEGMENTS;
  if (p.segs.size > limit) p.segs.delete(p.segs.keys().next().value);
}

// Bring the pack in: from Cache Storage if a visit before this one stored it, else from the network.
async function load(p) {
  p.cache = await caches.open(cacheName(p.image));
  // The image URL and the guest's data disk identity stay unchanged. Keep distinct
  // segment indexes for differently sized chunks. Reuse an existing desktop pack
  // on upgrades, rollback and app visits, without fetching a second copy.
  let kept;
  const candidates = p.mode ? ["", "fast", "compact"] : [""];
  if (p.mode === "solo") candidates.unshift("solo");
  const base = mode => "/__pack/" + p.image + (mode ? "~" + mode : "");
  for (const mode of candidates) {
    kept = await p.cache.match(base(mode) + "/index");
    if (kept) { p.mode = mode; break; }
  }
  p.base = base(p.mode);
  p.file = p.image.replace(/\.erofs$/, (p.mode ? "." + p.mode : "") + ".pack");
  p.chunk = ["compact", "solo"].includes(p.mode) ? SMALL : CHUNK;
  p.seg = SEG * CHUNK / p.chunk;
  // With no published index, the cache may still contain stale segments
  // from an interrupted download with a different chunk order.
  p.committed = 0;
  if (kept) { const idx = new Uint32Array(await kept.arrayBuffer()); p.index = new Map(); idx.forEach((c, i) => p.index.set(c, i)); p.total = idx.length; p.arrived = idx.length; p.state = "stored"; wake(p); return; }
  const res = await fetch(`/${p.file}`); if (!res.ok || !res.body) throw new Error(`pack: HTTP ${res.status}`);
  const reader = res.body.getReader(); let buf = new Uint8Array(0);
  const need = async (n) => { while (buf.length < n) { const { done, value } = await reader.read(); if (done) throw new Error("pack ended early"); const b = new Uint8Array(buf.length + value.length); b.set(buf); b.set(value, buf.length); buf = b; } };
  await need(16); if (new TextDecoder().decode(buf.subarray(0, 8)) !== PACK_MAGIC) throw new Error("not a pack");
  const dv = new DataView(buf.buffer, buf.byteOffset); if (dv.getUint32(8, true) !== p.chunk) throw new Error("pack of another chunk size"); const count = dv.getUint32(12, true);
  await need(16 + 4 * count); const idx = new Uint32Array(buf.slice(16, 16 + 4 * count).buffer); buf = buf.subarray(16 + 4 * count);
  p.index = new Map(); idx.forEach((c, i) => p.index.set(c, i)); p.total = count; p.state = "arriving"; wake(p);
  // Make each complete chunk readable before waking range requests. The cache
  // stores larger segments, so the current segment may still be filling up.
  let stored = true;
  const take = async (bytes) => {
    while (bytes.length) {
      if (p.arrived >= count) throw new Error("extra pack data");
      const seg = Math.floor(p.arrived / p.seg);
      const pending = p.pending ??= { seg, data: new Uint8Array(Math.min(p.seg, count - p.arrived) * p.chunk), have: 0 };
      const n = Math.min(bytes.length, pending.data.length - pending.have);
      pending.data.set(bytes.subarray(0, n), pending.have);
      pending.have += n;
      bytes = bytes.subarray(n);
      const arrived = seg * p.seg + Math.floor(pending.have / p.chunk);
      if (arrived === p.arrived) continue;
      p.arrived = arrived;
      wake(p);
      if (pending.have < pending.data.length) continue;
      const blob = new Blob([pending.data]);
      // Serve the pending bytes until put settles, even if concurrent
      // readbacks evict every other segment while the write is in flight.
      if (stored) try {
        await p.cache.put(`${p.base}/seg/${seg}`, new Response(blob));
        p.committed = seg + 1;
      } catch { stored = false; }
      rememberSegment(p, seg, blob);
      p.pending = null;
    }
  };
  if (buf.length) await take(buf);
  for (;;) { const { done, value } = await reader.read(); if (done) break; await take(value); }
  if (p.arrived !== count) throw new Error("pack ended early");
  if (stored) { try { await p.cache.put(`${p.base}/index`, new Response(idx)); p.state = "stored"; } catch { p.state = "memory"; } } else p.state = "memory";
  if (p.state === "stored") p.segs.clear();   // read from the cache from now on; free the memory
  wake(p);
}
// A single request for 4 MiB can touch up to 64 chunks in one stored
// segment. Share the in-flight Cache Storage read across concurrent consumers.
async function segment(p, number) {
  const blob = p.segs.get(number);
  if (blob) return blob;
  if (p.state !== "stored" && number >= p.committed) return null;
  if (p.reads.has(number)) return p.reads.get(number);
  const pending = (async () => {
    const response = await p.cache.match(p.base + "/seg/" + number);
    if (!response) return null;
    const value = await response.blob();
    // Pack segments are padded to whole chunks, including the image tail.
    if (value.size !== Math.min(p.seg, p.total - number * p.seg) * p.chunk) return null;
    rememberSegment(p, number, value);
    return value;
  })();
  p.reads.set(number, pending);
  try { return await pending; } finally { p.reads.delete(number); }
}

// The bytes of consecutive positions in one segment, or null on cache failure.
async function fromPack(p, i, count = 1) {
  const end = i + count;
  while (p.arrived < end && p.state === "arriving") await new Promise(resolve => p.waiters.push(resolve));
  if (p.arrived < end) return null;
  const s = Math.floor(i / p.seg), start = (i % p.seg) * p.chunk;
  const limit = start + count * p.chunk;
  if (p.pending?.seg === s) return new Blob([p.pending.data.subarray(start, limit)]);
  const blob = await segment(p, s);
  return blob ? blob.slice(start, limit) : null;
}

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url), range = /^bytes=(\d+)-(\d+)$/.exec(e.request.headers.get("range") || "");
  if (url.origin !== location.origin || e.request.method !== "GET" || !range || !/^\/[\w.-]+\.erofs$/.test(url.pathname)) return;
  // Standalone apps fetch only the ranges they touch, even after a desktop visit installed this worker.
  const solo = url.searchParams.get("solo") === "1";
  if (solo && url.searchParams.get("pack") !== "solo") return;
  e.respondWith(serve(e.request, url.pathname.slice(1), +range[1], +range[2], url.searchParams.get("pack") === "fast", solo).catch(() => fetch(e.request)));
});
async function serve(request, image, a, b, fast, solo) {
  // Leave unsupported requests to the origin, which caps reads at 64 MiB.
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || b < a || b - a >= 64 * 1048576) return fetch(request);
  const p = pack(image, fast, solo ? "solo" : ""); if (!p.index && p.state !== "failed") await new Promise((r) => p.waiters.push(r));
  if (!p.index || (p.size && a >= p.size)) return fetch(request);
  if (p.size) b = Math.min(b, p.size - 1);
  const first = Math.floor(a / p.chunk), last = Math.floor(b / p.chunk), out = new Array(last - first + 1);
  // Chunks this request covers: from the pack, from chunks kept earlier, else from the network in runs.
  // Loose 256 KiB chunks (including the browser pack) are valid for all
  // modes. Never store smaller pieces under the legacy chunk numbers.
  const key = c => (p.chunk === CHUNK ? "/__chunk/" : "/__small/") + image + "/" + c;
  const missing = [];
  // A loose chunk may be short only at EOF. A short middle chunk would
  // otherwise shift all following bytes when adjacent reads are combined.
  async function cached(key, start, chunk) {
    const r = await p.cache.match(key);
    if (!r) return null;
    const blob = await r.blob();
    if (blob.size === chunk) return blob;
    if (blob.size && blob.size < chunk && start + blob.size === await sizeOf(p, request.url)) return blob;
    return null;
  }
  async function loose(k) {
    const c = first + k;
    const blob = await cached(key(c), c * p.chunk, p.chunk);
    if (blob) { out[k] = blob; p.fromCache++; return; }
    if (p.chunk === SMALL) {
      const parent = Math.floor(c * SMALL / CHUNK);
      const full = await cached("/__chunk/" + image + "/" + parent, parent * CHUNK, CHUNK);
      if (full) {
        const offset = c * SMALL % CHUNK;
        out[k] = full.slice(offset, offset + SMALL);
        p.fromCache++; return;
      }
    }
    missing.push(k);
  }
  async function read(k, index, length) {
    const data = await fromPack(p, index, length);
    if (!data) return Promise.all(Array.from({ length }, (_, n) => loose(k + n)));
    out[k] = data;
    p.fromPack += length;
  }
  const reads = [];
  for (let k = 0; k < out.length;) {
    const index = p.index.get(first + k);
    if (index === undefined) { reads.push(loose(k++)); continue; }
    let length = 1;
    const limit = Math.min(out.length - k, p.seg - index % p.seg);
    while (length < limit && p.index.get(first + k + length) === index + length) length++;
    reads.push(read(k, index, length));
    k += length;
  }
  await Promise.all(reads);
  missing.sort((x, y) => x - y);
  for (let m = 0; m < missing.length;) { let n = m; while (n + 1 < missing.length && missing[n + 1] === missing[n] + 1) n++;
    const from = (first + missing[m]) * p.chunk, to = (first + missing[n] + 1) * p.chunk - 1;
    const r = await fetch(request.url, { headers: { range: `bytes=${from}-${to}` } }); if (r.status !== 206) throw new Error(`range: HTTP ${r.status}`);
    const range = /^bytes (\d+)-(\d+)\/(\d+)$/i.exec(r.headers.get("content-range") || "");
    if (!range) throw new Error("missing image range");
    const size = Number(range[3]), end = Math.min(to, size - 1);
    if (!Number.isSafeInteger(size) || size <= from || +range[1] !== from || +range[2] !== end) throw new Error("invalid image range");
    const blob = await r.blob();
    if (blob.size !== end - from + 1 || (p.size && p.size !== size)) throw new Error("inconsistent image length");
    p.size = size;
    p.networkBytes += blob.size;
    for (let k = m; k <= n && (k - m) * p.chunk < blob.size; k++) {
      const piece = blob.slice((k - m) * p.chunk, (k - m + 1) * p.chunk);
      out[missing[k]] = piece;
      p.fromNetwork++;
      p.cache.put(key(first + missing[k]), new Response(piece)).catch(() => {});
    }
    m = n + 1; }
  const total = await sizeOf(p, request.url);
  if (a >= total) return fetch(request);
  // A run of adjacent chunks occupies one slot in out.
  const parts = out.filter(Boolean);
  const whole = parts.length === 1 ? parts[0] : new Blob(parts);
  const offset = a - first * p.chunk, length = Math.min(b + 1, total) - a;
  const body = offset === 0 && length === whole.size ? whole : whole.slice(offset, offset + length);
  if (body.size !== length) throw new Error("incomplete image range");
  return new Response(body, { status: 206, headers: { "content-type": "application/octet-stream", "content-range": `bytes ${a}-${a + body.size - 1}/${total}`, "content-length": String(body.size), "accept-ranges": "bytes", "cross-origin-resource-policy": "same-origin" } });
}
async function sizeOf(p, url) {
  if (p.size) return p.size;
  const r = await fetch(url, { method: "HEAD" });
  const value = r.headers.get("content-length"), size = Number(value);
  // Errors can have their own Content-Length. Let the original range
  // request go through unchanged and retry the metadata on a later read.
  if (r.status !== 200 || !/^\d+$/.test(value) || !Number.isSafeInteger(size) || !size ||
      (p.size && p.size !== size)) throw new Error("invalid image length");
  p.size = size;
  return size;
}
