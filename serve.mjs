// Spike only: serves the test page, unkernel and the desktop image on localhost, cross-origin isolated.
import { createServer } from "node:http";
import { createReadStream, statSync } from "node:fs";
import { join, extname, normalize } from "node:path";
import { Readable } from "node:stream";
import { timingSafeEqual } from "node:crypto";
import { server as wisp, logging } from "@mercuryworkshop/wisp-js/server";
const HERE = new URL(".", import.meta.url).pathname, UK = join(HERE, "./node_modules/unkernel/dist");
const TYPES = { ".html": "text/html", ".mjs": "text/javascript", ".js": "text/javascript", ".wasm": "application/wasm", ".erofs": "application/octet-stream" };
// A model server of your own (another machine, Ollama, llama.cpp, LM Studio, vLLM): the page cannot
// call it directly unless that server answers with CORS headers and the browser is allowed onto the
// local network, so this server forwards for it. Only for this page: the request must be same-origin
// (a browser sets Sec-Fetch-Site itself; a page on another site cannot forge it), and it listens on
// 127.0.0.1. The address and key come with each request and are kept nowhere.
const ISO = { "cross-origin-resource-policy": "same-origin", "cache-control": "no-store" };
async function modelProxy(req, res, path) {
  const fail = (code, message) => { res.writeHead(code, { "content-type": "application/json", ...ISO }); res.end(JSON.stringify({ error: { message } })); };
  if (req.headers["sec-fetch-site"] !== "same-origin") return fail(403, "only this page may use this");
  let base; try { base = new URL(req.headers["x-llm-base"]); } catch { return fail(400, "x-llm-base is not a URL"); }
  if (!/^https?:$/.test(base.protocol)) return fail(400, "x-llm-base must be http or https");
  // The guest asks for /v1/...; the address may be given with or without a trailing /v1.
  const url = base.origin + base.pathname.replace(/\/+$/, "").replace(/\/v1$/, "") + path;
  const ac = new AbortController(); res.on("close", () => ac.abort());
  const headers = { "content-type": req.headers["content-type"] || "application/json" };
  if (req.headers.authorization) headers.authorization = req.headers.authorization;
  try {
    const r = await fetch(url, { method: req.method, headers, signal: ac.signal, duplex: "half",
      body: req.method === "GET" || req.method === "HEAD" ? undefined : Readable.toWeb(req) });
    res.writeHead(r.status, { "content-type": r.headers.get("content-type") || "application/json", ...ISO });
    if (r.body) for await (const chunk of r.body) res.write(chunk);
    res.end();
  } catch (e) {
    if (res.headersSent) return res.destroy();   // cut off mid-reply: end ours too
    fail(502, `cannot reach ${base.origin}: ${e.cause?.code || e.cause?.message || e.message}`);
  }
}
// The desktop's internet: the guest's TCP connections travel over a WebSocket (Wisp) to this server,
// which opens them from this computer. Only this page may use it (the Origin is checked), and the
// Wisp server refuses private and loopback addresses by default, so nothing in the tab can reach
// your router, your NAS or services on this computer through it. It sees which hosts are contacted
// and plain-http bytes; https stays encrypted end to end.
logging.set_level(logging.WARN);
// PORT moves the server (default 8790), e.g. for a second instance that measures a run.
const PORT = +process.env.PORT || 8790;
const PAGE_ORIGINS = new Set([`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`]);
// Bytes sent per file, at /stats (this computer only). The image is read by range, so this is the
// real download of a run: what the guest touched, not the file's size.
const sent = {};
// Sharing (a phone, through an https tunnel): off unless SHARE_TOKEN is set. A request that did not
// come to localhost must then carry the token: once as /?t=TOKEN, which sets a cookie, then the cookie.
// Without SHARE_TOKEN every such request is refused, so a tunnel alone opens nothing.
const SHARE_TOKEN = process.env.SHARE_TOKEN || "";
const LOCAL_HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
const cookieToken = (req) => /(?:^|;\s*)spike=([^;]+)/.exec(req.headers.cookie || "")?.[1] || "";
const allowed = (req) => LOCAL_HOSTS.has(req.headers.host) || (SHARE_TOKEN.length >= 16 && same(cookieToken(req), SHARE_TOKEN));
const server = createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  if (!LOCAL_HOSTS.has(req.headers.host) && SHARE_TOKEN.length >= 16 && u.searchParams.has("t") && same(u.searchParams.get("t"), SHARE_TOKEN)) {
    u.searchParams.delete("t"); res.writeHead(302, { "set-cookie": `spike=${SHARE_TOKEN}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400${req.headers["x-forwarded-proto"] === "https" ? "; Secure" : ""}`, location: u.pathname + u.search, "cache-control": "no-store" }); return res.end(); }
  if (!LOCAL_HOSTS.has(req.headers.host)) console.log(`[share] ${req.method} ${u.pathname} host=${req.headers.host} t=${u.searchParams.has("t") ? (same(u.searchParams.get("t"), SHARE_TOKEN) ? "ok" : `wrong(len ${u.searchParams.get("t").length})`) : "-"} cookie=${cookieToken(req) ? (same(cookieToken(req), SHARE_TOKEN) ? "ok" : "wrong") : "-"} -> ${allowed(req) ? "allowed" : "403"}`);
  if (!allowed(req)) { res.writeHead(403, { "content-type": "text/plain", "cache-control": "no-store" }); return res.end("not for you"); }
  if (u.pathname === "/client-log" && req.method === "POST") { let b = ""; req.on("data", (c) => { if (b.length < 4000) b += c; }); req.on("end", () => { console.log(`[client] ${b.replace(/[\r\n]+/g, " | ").slice(0, 2000)}`); res.writeHead(204).end(); }); return; }
  if (u.pathname === "/stats" && LOCAL_HOSTS.has(req.headers.host)) { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }); return res.end(JSON.stringify(sent)); }
  if (u.pathname.startsWith("/llm-proxy/")) return void modelProxy(req, res, u.pathname.slice(10) + u.search);
  let p = normalize(decodeURIComponent(u.pathname));
  if (p === "/") p = "/index.html";
  const file = p.startsWith("/vendor/unkernel/") ? join(UK, p.slice(17)) : join(HERE, p);
  let st; try { st = statSync(file); } catch { res.writeHead(404).end("no"); return; }
  const h = { "content-type": TYPES[extname(file)] || "application/octet-stream", "accept-ranges": "bytes", "cache-control": "no-store",
    "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp", "cross-origin-resource-policy": "same-origin" };
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
  if (m) { const a = +m[1], b = m[2] ? Math.min(+m[2], st.size - 1) : st.size - 1;
    res.writeHead(206, { ...h, "content-range": `bytes ${a}-${b}/${st.size}`, "content-length": b - a + 1 }); if (req.method === "HEAD") return res.end(); const k = sent[p] ||= { bytes: 0, requests: 0 }; k.bytes += b - a + 1; k.requests++; createReadStream(file, { start: a, end: b }).pipe(res); }
  else { res.writeHead(200, { ...h, "content-length": st.size }); if (req.method === "HEAD") return res.end(); const k = sent[p] ||= { bytes: 0, requests: 0 }; k.bytes += st.size; k.requests++; createReadStream(file).pipe(res); }
});
server.on("upgrade", (req, socket, head) => {
  // The page's own origin: localhost, or (with the token) the address this request came to.
  const ownOrigin = PAGE_ORIGINS.has(req.headers.origin) || (!LOCAL_HOSTS.has(req.headers.host) && [`https://${req.headers.host}`, `http://${req.headers.host}`].includes(req.headers.origin));
  if (!req.url.startsWith("/wisp/") || !allowed(req) || !ownOrigin) { socket.end("HTTP/1.1 403 Forbidden\r\n\r\n"); return; }
  wisp.routeRequest(req, socket, head);
});
server.listen(PORT, SHARE_TOKEN.length >= 16 && process.env.SHARE_BIND ? process.env.SHARE_BIND : "127.0.0.1", () => console.log(`unomarchy on http://localhost:${PORT}`));
