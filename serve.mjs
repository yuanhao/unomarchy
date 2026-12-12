// The local server: the page, unkernel, the image (by byte range) and the network relay, on this
// computer only. The public deployment is the Worker in deploy/; this is for development and tests.
import { createServer } from "node:http";
import { createReadStream, statSync } from "node:fs";
import { join, extname, normalize } from "node:path";
import { upgrade as relay } from "./deploy/relay/relay.mjs";   // the same relay the public deployment runs, limits included

const HERE = new URL(".", import.meta.url).pathname, SITE = join(HERE, "site"), UK = join(HERE, "node_modules/unkernel/dist"), WL = join(HERE, "node_modules/wland/dist");
const PORT = +process.env.PORT || 8790, HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]), ORIGINS = new Set([...HOSTS].map((h) => `http://${h}`));
const TYPES = { ".html": "text/html; charset=utf-8", ".woff2": "font/woff2", ".jpg": "image/jpeg", ".mjs": "text/javascript", ".js": "text/javascript", ".wasm": "application/wasm", ".sh": "text/plain; charset=utf-8", ".erofs": "application/octet-stream", ".pack": "application/octet-stream", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".txz": "application/octet-stream" };
// Only what the page needs is served: no dotfiles, no node_modules, no sources of the build.
const PUBLIC = /^\/(index\.html|about\.html|home\.html|options\.html|track\.mjs|version\.mjs|assets\/[\w.-]+|check\.html|app\.mjs|guest-start\.sh|fast\.html|fast(?:-wm|-menu|-apps|-picker|-bt|-extra|-panels|-unavailable|-lock)?\.mjs|guest-fast\.sh|addon(?:-[a-z0-9]+)?\.txz(?:\.\d)?|packages\.txt|sw\.js|config\.js|[\w.-]+\.pack|[\w.-]+\.erofs|vendor\/unkernel\/[\w./-]+|vendor\/wland\/[\w./-]+)$/;
// The headers the machine needs: threads and shared memory want a cross-origin isolated page.
const ISOLATE = { "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp", "cross-origin-resource-policy": "same-origin" };
// Bytes sent per file, at /stats: the image is read by range, so this is the real download of a run.
const sent = {};
// The image ranges asked for, in order (/stats?order=1): what tools/make-pack.mjs builds the boot pack from.
const order = [];

const server = createServer((req, res) => {
  if (!HOSTS.has(req.headers.host)) { res.writeHead(403).end("this server answers on localhost only"); return; }
  const u = new URL(req.url, "http://x");
  // The relay's address for this visit. The public Worker checks a human here; locally there is nothing to check.
  if (u.pathname === "/session" && req.method === "POST") { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store", ...ISOLATE }); return res.end(JSON.stringify(process.env.NO_RELAY ? {} : { relay: "/wisp/" })); }
  // Where the visitor is, for the weather. The public Worker reads it off the request; here Omarchy's own lookup is asked.
  if (u.pathname === "/geo") { fetch("https://geo.omarchy.org/", { signal: AbortSignal.timeout(6000) }).then((r) => r.text()).then((t) => { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store", ...ISOLATE }); res.end(t); }, () => { res.writeHead(502, ISOLATE).end("{}"); }); return; }
  if (u.pathname === "/config.js") { res.writeHead(200, { "content-type": "text/javascript", "cache-control": "no-store", ...ISOLATE }); return res.end(`window.UNOMARCHY_IMAGE=${JSON.stringify(process.env.IMAGE || "arch.erofs")};`); }
  if (u.pathname === "/stats" && u.searchParams.has("order")) { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }); return res.end(JSON.stringify(order)); }
  if (u.pathname === "/stats") { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }); return res.end(JSON.stringify(sent)); }
  let p; try { p = normalize(decodeURIComponent(u.pathname)); } catch { res.writeHead(400).end("bad path"); return; }
  if (p === "/" || p === "/desktop") p = "/fast.html";   // the site opens on the fast page; the one that runs Hyprland is /index.html
  if (!PUBLIC.test(p) || p.includes("..")) { res.writeHead(404, { "content-type": "text/plain" }).end("not found"); return; }
  const file = p.startsWith("/vendor/unkernel/") ? join(UK, p.slice(17)) : p.startsWith("/vendor/wland/") ? join(WL, p.slice(14)) : /\.(erofs|pack)$|^\/addon|^\/packages\.txt$/.test(p) ? join(HERE, p) : join(SITE, p);   // built files sit at the top, the pages in site/
  let st; try { st = statSync(file); if (!st.isFile()) throw 0; } catch { res.writeHead(404, { "content-type": "text/plain" }).end("not found"); return; }
  const h = { "content-type": TYPES[extname(file)] || "application/octet-stream", "accept-ranges": "bytes", "cache-control": "no-store", ...ISOLATE };
  const count = (n) => { const k = (sent[p] ||= { bytes: 0, requests: 0 }); k.bytes += n; k.requests++; };
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
  if (m) { const a = +m[1], b = m[2] ? Math.min(+m[2], st.size - 1) : st.size - 1;
    if (a > b) { res.writeHead(416, { "content-range": `bytes */${st.size}` }).end(); return; }
    res.writeHead(206, { ...h, "content-range": `bytes ${a}-${b}/${st.size}`, "content-length": b - a + 1 }); if (req.method === "HEAD") return res.end(); count(b - a + 1); if (p.endsWith(".erofs")) order.push([a, b]); createReadStream(file, { start: a, end: b }).pipe(res); }
  else { res.writeHead(200, { ...h, "content-length": st.size }); if (req.method === "HEAD") return res.end(); count(st.size); createReadStream(file).pipe(res); }
});
// The desktop's internet: the machine's TCP travels over a WebSocket (Wisp) to this server, which
// opens the connections from this computer. Only this page may use it (the Origin is checked), and
// the relay refuses private and loopback addresses, so nothing in the tab reaches your router or
// services on this computer. It sees which hosts are contacted; https stays encrypted.
server.on("upgrade", (req, socket, head) => {
  if (!req.url.startsWith("/wisp/") || !HOSTS.has(req.headers.host) || !ORIGINS.has(req.headers.origin) || process.env.NO_RELAY) { socket.end("HTTP/1.1 403 Forbidden\r\n\r\n"); return; }
  req.headers["x-client"] = "local"; relay(req, socket, head);
});
server.listen(PORT, "127.0.0.1", () => console.log(`unomarchy on http://localhost:${PORT}`));
