import { pageFor, previousAddress } from "./site/routes.mjs";
// The local server: the page, unkernel, the image (by byte range) and a relay for tests, on this
// computer only. The public deployment is the Worker in deploy/; this is for development and tests.
import { createServer } from "node:http";
import { once } from "node:events";
import { createReadStream, readFileSync, statSync } from "node:fs";
import { join, extname, normalize } from "node:path";
import { createRelay } from "./relay/relay.mjs";   // the relay a visitor runs on their own computer, here at /wisp/ for tests (?relay=/wisp/)

const HERE = new URL(".", import.meta.url).pathname, SITE = join(HERE, "site"), UK = join(HERE, "node_modules/unkernel/dist"), WL = join(HERE, "node_modules/wland/dist");
// Only the paired preview supplies this port. Never take a URL from a request.
const learnPort = Number(process.env.LEARN_PREVIEW_PORT);
const learnHome = Number.isInteger(learnPort) && learnPort > 0 && learnPort <= 65535
  ? `http://localhost:${learnPort}/?track=0` : null;
const TYPES = { ".md": "text/markdown; charset=utf-8", ".xml": "application/xml", ".txt": "text/plain", ".html": "text/html; charset=utf-8", ".woff2": "font/woff2", ".jpg": "image/jpeg", ".mp4": "video/mp4", ".mjs": "text/javascript", ".js": "text/javascript", ".wasm": "application/wasm", ".sh": "text/plain; charset=utf-8", ".erofs": "application/octet-stream", ".pack": "application/octet-stream", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".txz": "application/octet-stream" };
// Only what the page needs is served: no dotfiles, no node_modules, no sources of the build.
const PUBLIC = /^\/((?:lessons|linux-session|progress|desktop-lessons|embed|embed-code|learn)\.mjs|(?:learn|embed)\.css|touch-keys\.mjs|solo(?:-ui)?\.mjs|solo\.html|playground\.css|playground\.mjs|routes\.mjs|guide\.(?:css|mjs)|theme-list\.mjs|assets\/themes\/[\w-]+\.jpg|robots\.txt|sitemap\.xml|llms\.txt|boot-pack\.mjs|metrics\.mjs|index\.html|about\.html|home\.html|options\.html|posthog\.mjs|track\.mjs|version\.mjs|assets\/[\w.-]+|internet\.html|relay\.sh|relay\.mjs|app\.mjs|guest-start\.sh|fast\.html|fast(?:-filters|-runtime|-wm|-menu|-apps|-picker|-bt|-extra|-panels|-unavailable|-lock)?\.mjs|guest-fast\.sh|addon(?:-[a-z0-9]+)?\.txz(?:\.\d)?|packages\.txt|sw\.js|config\.js|[\w.-]+\.pack|[\w.-]+\.erofs|vendor\/unkernel\/[\w./-]+|vendor\/wland\/[\w./-]+)$/;
// The headers the machine needs: threads and shared memory want a cross-origin isolated page.
const ISOLATE = { "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp", "cross-origin-resource-policy": "same-origin" };
// Bytes sent per file, at /stats: the image is read by range, so this is the real download of a run.
const sent = {};
// The image ranges asked for, in order (/stats?order=1): what tools/make-pack.mjs builds the boot pack from.
const order = [];

const server = createServer((req, res) => {
  if (!HOSTS.has(req.headers.host)) { res.writeHead(403).end("this server answers on localhost only"); return; }
  const u = new URL(req.url, "http://x");
  // Where the visitor is, for the weather. The public Worker reads it off the request; here Omarchy's own lookup is asked.
  if (u.pathname === "/geo") { fetch("https://geo.omarchy.org/", { signal: AbortSignal.timeout(6000) }).then((r) => r.text()).then((t) => { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store", ...ISOLATE }); res.end(t); }, () => { res.writeHead(502, ISOLATE).end("{}"); }); return; }
  if (u.pathname === "/config.js") { res.writeHead(200, { "content-type": "text/javascript", "cache-control": "no-store", ...ISOLATE }); return res.end(`window.UNOMARCHY_IMAGE=${JSON.stringify(process.env.IMAGE || "arch.erofs")};window.UNOMARCHY_COMPACT_PACK=${process.env.COMPACT_PACK === "1"};window.UNOMARCHY_SOLO_PACK=${process.env.SOLO_PACK === "1"};`); }
  if (u.pathname === "/stats" && u.searchParams.has("order")) { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }); return res.end(JSON.stringify(order)); }
  if (u.pathname === "/stats") { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }); return res.end(JSON.stringify(sent)); }
  let p; try { p = normalize(decodeURIComponent(u.pathname)); } catch { res.writeHead(400).end("bad path"); return; }
  const previous = previousAddress(u);
  if (previous) { res.writeHead(p === "/" ? 302 : 301, {location: previous + u.search}).end(); return; }
  const page = pageFor(u.pathname);
  if (page) p = page;
  if ((!page && !PUBLIC.test(p)) || p.includes("..")) { res.writeHead(404, { "content-type": "text/plain" }).end("not found"); return; }
  const file = p.startsWith("/vendor/unkernel/") ? join(UK, p.slice(17)) : p.startsWith("/vendor/wland/") ? join(WL, p.slice(14)) : /\.(erofs|pack)$|^\/addon|^\/packages\.txt$/.test(p) ? join(HERE, p) : p === "/relay.sh" ? join(HERE, "relay/relay.sh") : p === "/relay.mjs" ? join(HERE, "relay.bundle.mjs") : join(SITE, p);   // built files sit at the top, the pages in site/
  let st; try { st = statSync(file); if (!st.isFile()) throw 0; } catch { res.writeHead(404, { "content-type": "text/plain" }).end("not found"); return; }
  const h = { "content-type": TYPES[extname(file)] || "application/octet-stream", "accept-ranges": "bytes", "cache-control": "no-store", ...ISOLATE };
  h["referrer-policy"] = "no-referrer";
  h["x-content-type-options"] = "nosniff";
  if (p === "/embed.html") h["cross-origin-resource-policy"] = "cross-origin";
  if (["/fast.html", "/solo.html", "/index.html", "/embed.html"].includes(p)) h["x-robots-tag"] = "noindex";
  const count = (n) => { const k = (sent[p] ||= { bytes: 0, requests: 0 }); k.bytes += n; k.requests++; };
  if (learnHome && (p === "/home.html" || p === "/about.html" || p === "/learn.html" || p.startsWith("/learn/"))) {
    const body = Buffer.from(readFileSync(file, "utf8").replaceAll(
      '<a href="https://learn.unomarchy.com/"', `<a href="${learnHome}"`));
    res.writeHead(200, { ...h, "accept-ranges": "none", "content-length": body.length });
    if (req.method === "HEAD") return res.end();
    count(body.length);
    return res.end(body);
  }
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
  if (m) { const a = +m[1], b = m[2] ? Math.min(+m[2], st.size - 1) : st.size - 1;
    if (a > b) { res.writeHead(416, { "content-range": `bytes */${st.size}` }).end(); return; }
    res.writeHead(206, { ...h, "content-range": `bytes ${a}-${b}/${st.size}`, "content-length": b - a + 1 }); if (req.method === "HEAD") return res.end(); count(b - a + 1); if (p.endsWith(".erofs")) order.push([a, b]); createReadStream(file, { start: a, end: b }).pipe(res); }
  else { res.writeHead(200, { ...h, "content-length": st.size }); if (req.method === "HEAD") return res.end(); count(st.size); createReadStream(file).pipe(res); }
});
// Port zero asks the OS for a free port. Restrict HTTP and relay access to the actual bound port.
server.listen(Number(process.env.PORT || 8790), "127.0.0.1");
await once(server, "listening");
const PORT = server.address().port, HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]), ORIGINS = new Set([...HOSTS].map((h) => `http://${h}`));
// The relay for tests and development, at /wisp/ (a page opened with ?relay=/wisp/ uses it). Visitors of the public site run
// relay/relay.mjs themselves; this is the same code, answering this server's own pages only.
const relay = createRelay({ origins: [...ORIGINS] });
server.on("upgrade", (req, socket, head) => {
  if (!req.url.startsWith("/wisp/") || !HOSTS.has(req.headers.host)) { socket.end("HTTP/1.1 403 Forbidden\r\n\r\n"); return; }
  relay.upgrade(req, socket, head);
});
if (learnHome) process.send?.({port:PORT});
console.log(`unomarchy on http://localhost:${PORT}`);
