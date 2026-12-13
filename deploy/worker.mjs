// unomarchy in public: the page (static assets), the system image (R2, by byte range, cached at the
// edge). The machine's internet does not pass through here: a visitor runs the relay on their own
// computer (relay/, served as /relay.sh and /relay.mjs).

// The machine needs threads and shared memory, which a browser gives only to a cross-origin isolated page.
const ISOLATE = { "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp", "cross-origin-resource-policy": "same-origin" };
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...ISOLATE, ...headers } });

// The image is stored in R2 as equal parts under its name (wrangler uploads at most 315 MB per
// object), with a manifest giving the size. It is read in ranges; each range is cached at the edge
// under its own address, since the cache does not keep partial responses. Image names carry their
// version, so a range never changes.
const manifests = new Map();
async function manifestOf(env, name) {
  if (manifests.has(name)) return manifests.get(name);
  const obj = await env.IMAGES.get(`${name}/manifest.json`); if (!obj) return null;
  const m = await obj.json(); if (!(m.size > 0 && m.part > 0)) return null;
  manifests.set(name, m); return m;
}
// Bytes a..b of the image, read from the part or parts that hold them.
function bytes(env, name, m, a, b) {
  const { readable, writable } = new TransformStream();
  (async () => { try { for (let i = Math.floor(a / m.part); i * m.part <= b; i++) { const from = Math.max(a, i * m.part) - i * m.part, to = Math.min(b, (i + 1) * m.part - 1) - i * m.part;
      const obj = await env.IMAGES.get(`${name}/part-${String(i).padStart(4, "0")}`, { range: { offset: from, length: to - from + 1 } }); if (!obj) throw new Error(`part ${i} of ${name} is missing`);
      await obj.body.pipeTo(writable, { preventClose: true }); }
    await writable.close(); } catch (e) { await writable.abort(e).catch(() => {}); } })();
  return readable;
}
async function image(request, env, ctx, name) {
  const m = await manifestOf(env, name); if (!m) return new Response("no such image", { status: 404, headers: ISOLATE });
  const base = { "content-type": "application/octet-stream", "accept-ranges": "bytes", etag: `"${m.sha256.slice(0, 32)}"`, "cache-control": "public, max-age=31536000, immutable", ...ISOLATE };
  if (request.method === "HEAD") return new Response(null, { headers: { ...base, "content-length": String(m.size) } });
  const r = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get("range") || "");
  // No range: the whole object in one stream (the boot pack is fetched this way).
  if (!r) return new Response(bytes(env, name, m, 0, m.size - 1), { headers: { ...base, "content-length": String(m.size) } });
  const a = +r[1], b = Math.min(r[2] === "" ? m.size - 1 : +r[2], m.size - 1);
  if (a > b || a >= m.size || b - a >= 64 * 1048576) return new Response(null, { status: 416, headers: { "content-range": `bytes */${m.size}`, ...ISOLATE } });
  const cacheKey = new Request(`https://image.internal/${name}/${a}-${b}`), cache = caches.default;
  let part = await cache.match(cacheKey);
  if (!part) { part = new Response(bytes(env, name, m, a, b), { headers: { "cache-control": "public, max-age=31536000, immutable", "content-length": String(b - a + 1) } }); ctx.waitUntil(cache.put(cacheKey, part.clone())); }
  return new Response(part.body, { status: 206, headers: { ...base, "content-range": `bytes ${a}-${b}/${m.size}`, "content-length": String(b - a + 1) } });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url), path = url.pathname;
    // One address: a stored machine belongs to the address it was made at, so www must not be a second one.
    if (url.hostname === "www.unomarchy.com") { url.hostname = "unomarchy.com"; return Response.redirect(url.href, 301); }
    // What the page needs to know before it starts: the image to boot and how much a start reads.
    if (path === "/config.js") return new Response(`window.UNOMARCHY_IMAGE=${JSON.stringify(env.IMAGE || "arch.erofs")};window.UNOMARCHY_START_BYTES=${+env.START_BYTES || 330e6};`, { headers: { "content-type": "text/javascript", "cache-control": "no-store", ...ISOLATE } });
    if (/^\/[\w.-]+\.(erofs|pack)$/.test(path) && (request.method === "GET" || request.method === "HEAD")) return image(request, env, ctx, path.slice(1));

    // Where the visitor is, for the weather widget: what Cloudflare already knows of the request, handed to the visitor's own page and kept nowhere.
    if (path === "/geo") { const cf = request.cf || {}; return json({ name: cf.city || "", latitude: parseFloat(cf.latitude), longitude: parseFloat(cf.longitude), country: cf.country || "", timezone: cf.timezone || "" }); }


    // "/" is the homepage and "/desktop" the machine. "/?mem=…" is how machines were linked before the homepage existed.
    if (path === "/" && url.search) return Response.redirect(new URL("/desktop" + url.search, url).href, 302);
    const page = path === "/" ? "/home.html" : path === "/desktop" ? "/fast.html" : null;
    const res = await env.ASSETS.fetch(page ? new Request(new URL(page, url), request) : request);
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(ISOLATE)) out.headers.set(k, v);
    out.headers.set("x-content-type-options", "nosniff"); out.headers.set("referrer-policy", "no-referrer");
    return out;
  },
};

