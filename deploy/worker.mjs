// unomarchy in public: the page (static assets), the system image (R2, by byte range, cached at the
// edge), the human check, and the door to the web relay (a container).
import { DurableObject } from "cloudflare:workers";

// The machine needs threads and shared memory, which a browser gives only to a cross-origin isolated page.
const ISOLATE = { "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp", "cross-origin-resource-policy": "same-origin" };
const COOKIE = "unomarchy_pass", PASS_SECONDS = 12 * 3600;
const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
async function sign(secret, text) { const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); return hex(await crypto.subtle.sign("HMAC", key, enc.encode(text))); }
const sameText = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const clientOf = (request) => request.headers.get("cf-connecting-ip") || "unknown";
// The pass: "expiry.signature", bound to the visitor's address, so a copied cookie is no use elsewhere.
async function makePass(env, request) { const exp = Math.floor(Date.now() / 1000) + PASS_SECONDS; return `${exp}.${await sign(env.PASS_SECRET, `${exp}|${clientOf(request)}`)}`; }
async function hasPass(env, request) {
  if (!env.TURNSTILE_SECRET) return true;   // no human check configured: a private or test deployment
  const m = new RegExp(`(?:^|;\\s*)${COOKIE}=(\\d+)\\.([0-9a-f]{64})`).exec(request.headers.get("cookie") || ""); if (!m) return false;
  return +m[1] > Date.now() / 1000 && sameText(m[2], await sign(env.PASS_SECRET, `${m[1]}|${clientOf(request)}`));
}
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...ISOLATE, ...headers } });

// The image is read in ranges. Each range is cached at the edge under its own address, since the
// cache does not keep partial responses; image names carry their version, so a range never changes.
async function image(request, env, ctx, key) {
  const head = await env.IMAGES.head(key); if (!head) return new Response("no such image", { status: 404 });
  const base = { "content-type": "application/octet-stream", "accept-ranges": "bytes", etag: head.httpEtag, "cache-control": "public, max-age=31536000, immutable", ...ISOLATE };
  if (request.method === "HEAD") return new Response(null, { headers: { ...base, "content-length": String(head.size) } });
  const m = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get("range") || "");
  if (!m) return new Response((await env.IMAGES.get(key)).body, { headers: { ...base, "content-length": String(head.size) } });
  const a = +m[1], b = Math.min(m[2] === "" ? head.size - 1 : +m[2], head.size - 1);
  if (a > b || a >= head.size || b - a >= 64 * 1048576) return new Response(null, { status: 416, headers: { "content-range": `bytes */${head.size}` } });
  const cacheKey = new Request(`https://image.internal/${key}/${head.etag}/${a}-${b}`), cache = caches.default;
  let part = await cache.match(cacheKey);
  if (!part) { const obj = await env.IMAGES.get(key, { range: { offset: a, length: b - a + 1 } }); part = new Response(obj.body, { headers: { "cache-control": "public, max-age=31536000, immutable", "content-length": String(b - a + 1) } }); ctx.waitUntil(cache.put(cacheKey, part.clone())); }
  return new Response(part.body, { status: 206, headers: { ...base, "content-range": `bytes ${a}-${b}/${head.size}`, "content-length": String(b - a + 1) } });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url), path = url.pathname;
    // What the page needs to know before it starts: the image to boot and how much a start reads.
    if (path === "/config.js") return new Response(`window.UNOMARCHY_IMAGE=${JSON.stringify(env.IMAGE || "desktop.erofs")};window.UNOMARCHY_START_BYTES=${+env.START_BYTES || 240e6};`, { headers: { "content-type": "text/javascript", "cache-control": "no-store", ...ISOLATE } });
    if (/^\/[\w.-]+\.erofs$/.test(path) && (request.method === "GET" || request.method === "HEAD")) return image(request, env, ctx, path.slice(1));

    // The human check. /check.html shows it (not isolated: the widget is another site's frame) and posts the token here.
    if (path === "/session" && request.method === "POST") {
      if (request.headers.get("sec-fetch-site") && request.headers.get("sec-fetch-site") !== "same-origin") return json({ error: "this page only" }, 403);
      if (await hasPass(env, request)) return json(env.RELAY ? { relay: "/wisp/" } : {});
      let token = ""; try { token = (await request.json()).token || ""; } catch {}
      if (!token) return json({ error: "check needed", sitekey: env.TURNSTILE_SITEKEY }, 401);
      const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, remoteip: clientOf(request) }) });
      const ok = (await r.json().catch(() => ({}))).success === true;
      if (!ok) return json({ error: "the check did not pass", sitekey: env.TURNSTILE_SITEKEY }, 401);
      return json(env.RELAY ? { relay: "/wisp/" } : {}, 200, { "set-cookie": `${COOKIE}=${await makePass(env, request)}; Path=/; Max-Age=${PASS_SECONDS}; HttpOnly; Secure; SameSite=Strict` });
    }
    if (path === "/check-config") return json({ sitekey: env.TURNSTILE_SITEKEY || null });

    // The web relay: this page only, with a pass, and one container per group of visitors.
    if (path.startsWith("/wisp/")) {
      if (!env.RELAY) return new Response("no relay here", { status: 404 });
      if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response("a WebSocket is expected", { status: 426 });
      if (request.headers.get("origin") !== url.origin) return new Response("this page only", { status: 403 });
      if (!(await hasPass(env, request))) return new Response("check needed", { status: 401 });
      const client = clientOf(request), shards = Math.max(1, +env.RELAY_SHARDS || 1);
      let h = 0; for (const c of client) h = (h * 31 + c.charCodeAt(0)) >>> 0;   // one visitor always reaches the same container, where their limits are counted
      const headers = new Headers(request.headers); headers.set("x-client", client); headers.set("x-relay-secret", env.PASS_SECRET);
      return env.RELAY.getByName(`relay-${h % shards}`).fetch(new Request(request, { headers }));
    }

    const res = await env.ASSETS.fetch(request);
    const out = new Response(res.body, res);
    if (path !== "/check.html") for (const [k, v] of Object.entries(ISOLATE)) out.headers.set(k, v);
    out.headers.set("x-content-type-options", "nosniff"); out.headers.set("referrer-policy", "no-referrer");
    return out;
  },
};

// One relay container. It starts on the first visitor and stops after a quiet spell.
const QUIET_MS = 10 * 60 * 1000;
export class Relay extends DurableObject {
  constructor(ctx, env) { super(ctx, env); if (ctx.container?.running) void ctx.blockConcurrencyWhile(() => ctx.container.setInactivityTimeout(QUIET_MS)); }
  async fetch(request) {
    this.starting ??= this.start().finally(() => { this.starting = undefined; });
    await this.starting;
    const url = new URL(request.url); url.protocol = "http:"; url.host = "container";
    const forwarded = new Request(url, request); forwarded.headers.delete("host");
    return this.ctx.container.getTcpPort(8080).fetch(forwarded);
  }
  async start() {
    const c = this.ctx.container;
    if (!c.running) c.start({ enableInternet: true, env: { RELAY_SECRET: this.env.PASS_SECRET, ...(this.env.RELAY_LIMITS ? JSON.parse(this.env.RELAY_LIMITS) : {}) } });
    await c.setInactivityTimeout(QUIET_MS);
    let last; for (let i = 0; i < 150; i++) { try { const r = await c.getTcpPort(8080).fetch("http://container/health", { signal: AbortSignal.timeout(1000) }); await r.body?.cancel(); if (r.ok) return; last = new Error(`health ${r.status}`); } catch (e) { last = e; } await scheduler.wait(200); }
    throw new Error("the relay did not start", { cause: last });
  }
}
