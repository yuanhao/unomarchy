// The local server: the page, unkernel, the image (by byte range) and a relay for tests, on this
// computer only. The public deployment is the Worker in deploy/; this is for development and tests.
import { createServer } from "node:http";
import { createReadStream, statSync, readFileSync } from "node:fs";
import { join, extname, normalize } from "node:path";
import { createRelay } from "./relay/relay.mjs";   // the relay a visitor runs on their own computer, shared with both development desktops

const HERE = new URL(".", import.meta.url).pathname, SITE = join(HERE, "site"), UK = join(HERE, "node_modules/unkernel/dist"), WL = join(HERE, "node_modules/wland/dist");
const PORT = +process.env.PORT || 8790, HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]), ORIGINS = new Set([...HOSTS].map((h) => `http://${h}`));
const TYPES = { ".css": "text/css; charset=utf-8", ".html": "text/html; charset=utf-8", ".woff2": "font/woff2", ".jpg": "image/jpeg", ".mp4": "video/mp4", ".mjs": "text/javascript", ".js": "text/javascript", ".wasm": "application/wasm", ".sh": "text/plain; charset=utf-8", ".erofs": "application/octet-stream", ".pack": "application/octet-stream", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".txz": "application/octet-stream" };
// Only what the page needs is served: no dotfiles, no node_modules, no sources of the build.
const PUBLIC = /^\/(index\.html|about\.html|home\.html|options\.html|track\.mjs|version\.mjs|assets\/[\w.-]+|internet\.html|relay\.sh|relay\.mjs|app\.mjs|guest-start\.sh|fast\.html|fast-native\.css|fast(?:-native|-performance|-wm|-menu|-apps|-picker|-bt|-extra|-panels|-unavailable|-lock)?\.mjs|guest-fast\.sh|addon(?:-[a-z0-9]+)?\.txz(?:\.\d)?|packages\.txt|sw\.js|config\.js|[\w.-]+\.pack|[\w.-]+\.erofs|vendor\/unkernel\/[\w./-]+|vendor\/wland\/[\w./-]+)$/;
// The headers the machine needs: threads and shared memory want a cross-origin isolated page.
const ISOLATE = { "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp", "cross-origin-resource-policy": "same-origin" };
// Bytes sent per file, at /stats: the image is read by range, so this is the real download of a run.
const sent = {};
// The image ranges asked for, in order (/stats?order=1): what tools/make-pack.mjs builds the boot pack from.
const order = [];

const agentLab = process.env.AGENT_LAB === "1";
const wasiGzip = agentLab && process.env.WASI_GZIP && readFileSync(process.env.WASI_GZIP);
const wasiSearch = wasiGzip && process.env.WASI_SEARCH && readFileSync(process.env.WASI_SEARCH);
// Only the disposable lab may load a modified SMP binary.
const armVariant = agentLab && process.env.ARM_VARIANT;
const armKernel = armVariant && await (await import("./tools/arm-variant.mjs")).labKernel(armVariant);
const probe = process.env.SCROLL_PROBE === "1" && await import("./tools/scroll-server.mjs");
const watchId = process.env.WATCH_VIDEO_ID;
if (watchId && !/^[\w-]{11}$/.test(watchId)) throw Error("Invalid WATCH_VIDEO_ID");
const server = createServer((req, res) => {
  if (!HOSTS.has(req.headers.host)) { res.writeHead(403).end("this server answers on localhost only"); return; }
  const u = new URL(req.url, "http://x");
  if (agentLab) {
    if (/^\/host-js\/(index\.html|(?:lab|trial|task|worker|adaptive)\.mjs)$/.test(u.pathname)) {
      res.writeHead(200, { ...ISOLATE, "content-security-policy": "connect-src 'self' blob: data:", "content-type": TYPES[extname(u.pathname)], "cache-control": "no-store" });
      return res.end(readFileSync(join(HERE, "tools", u.pathname.slice(1))));
    }
    if (u.pathname === "/geo") return res.writeHead(503).end("{}");
    if (armKernel && u.pathname === "/agent-arm.wasm") {
      res.writeHead(200, { ...ISOLATE, "content-type": TYPES[".wasm"], "cache-control": "no-store" });
      return res.end(armKernel);
    }
    if (u.pathname === "/snapshot-lab") {
      res.writeHead(200, { ...ISOLATE, "content-security-policy": "connect-src 'self' blob: data:", "content-type": TYPES[".html"], "cache-control": "no-store" });
      return res.end(readFileSync(join(HERE, "tools/snapshot-lab.html")));
    }
    if (wasiSearch && u.pathname === "/lab-search.wasm") {
      res.writeHead(200, { ...ISOLATE, "content-type": TYPES[".wasm"], "cache-control": "no-store" });
      return res.end(wasiSearch);
    }
    if (wasiGzip && u.pathname === "/lab-gzip.wasm") {
      res.writeHead(200, { ...ISOLATE, "content-type": TYPES[".wasm"], "cache-control": "no-store" });
      return res.end(wasiGzip);
    }
    if (u.pathname === "/agent-lab") {
      const query = "?keep=0&net=0";
      if (u.search !== query) return res.writeHead(302, { location: "/agent-lab" + query }).end();
      const html = readFileSync(join(SITE, "fast.html"), "utf8");
      res.writeHead(200, { ...ISOLATE, "content-security-policy": "connect-src 'self' blob: data:", "content-type": TYPES[".html"], "cache-control": "no-store" });
      const variant = armKernel ? `<meta name="arm-lab" content="${armVariant}">` : "";
      const tools = (wasiGzip ? '<meta name="wasi-gzip">' : "") + (wasiSearch ? '<meta name="wasi-search">' : "");
      return res.end(html.replace("<title>", variant + tools + "<title>") + '<script type="module" src="/agent-lab.mjs"></script>');
    }
    if (["/wasi-lab.mjs", "/agent-lab.mjs", "/agent-files.mjs", "/snapshot-lab.mjs", "/snapshot-session.mjs", "/snapshot-trial.mjs"].includes(u.pathname)) {
      res.writeHead(200, { ...ISOLATE, "content-type": TYPES[".mjs"], "cache-control": "no-store" });
      return res.end(readFileSync(join(HERE, "tools", u.pathname.slice(1))));
    }
  }
  if (watchId && u.pathname === "/watch-probe") {
    const script = readFileSync(join(HERE, "tools/watch-probe.mjs"), "utf8").replace("VIDEO_ID_HERE", watchId)
      .replace("METRICS_PY_BASE64", readFileSync(join(HERE,"tools/renderer-metrics.py")).toString("base64"));
    const html = readFileSync(join(SITE, "fast.html"), "utf8");
    res.writeHead(200, { ...ISOLATE, "content-type": TYPES[".html"], "cache-control": "no-store" });
    return res.end(html + `<script type="module">${script}</script>`);
  }
  if (probe && probe.serveProbe(u.pathname, res, ISOLATE)) return;
  // Where the visitor is, for the weather. The public Worker reads it off the request; here Omarchy's own lookup is asked.
  if (u.pathname === "/geo") { fetch("https://geo.omarchy.org/", { signal: AbortSignal.timeout(6000) }).then((r) => r.text()).then((t) => { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store", ...ISOLATE }); res.end(t); }, () => { res.writeHead(502, ISOLATE).end("{}"); }); return; }
  if (u.pathname === "/config.js") { res.writeHead(200, { "content-type": "text/javascript", "cache-control": "no-store", ...ISOLATE }); return res.end(`window.UNOMARCHY_IMAGE=${JSON.stringify(process.env.IMAGE || "arch.erofs")};window.UNOMARCHY_LOCAL_RELAY=${agentLab ? "null" : '"/wisp/"'};`); }
  if (u.pathname === "/stats" && u.searchParams.has("order")) { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }); return res.end(JSON.stringify(order)); }
  if (u.pathname === "/stats") { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }); return res.end(JSON.stringify(sent)); }
  let p; try { p = normalize(decodeURIComponent(u.pathname)); } catch { res.writeHead(400).end("bad path"); return; }
  if (p === "/" || p === "/desktop") p = "/fast.html";   // the site opens on the fast page; the one that runs Hyprland is /index.html
  if (!PUBLIC.test(p) || p.includes("..")) { res.writeHead(404, { "content-type": "text/plain" }).end("not found"); return; }
  const file = p.startsWith("/vendor/unkernel/") ? join(UK, p.slice(17)) : p.startsWith("/vendor/wland/") ? join(WL, p.slice(14)) : /\.(erofs|pack)$|^\/addon|^\/packages\.txt$/.test(p) ? join(HERE, p) : p === "/relay.sh" ? join(HERE, "relay/relay.sh") : p === "/relay.mjs" ? join(HERE, "relay.bundle.mjs") : join(SITE, p);   // built files sit at the top, the pages in site/
  let st; try { st = statSync(file); if (!st.isFile()) throw 0; } catch { res.writeHead(404, { "content-type": "text/plain" }).end("not found"); return; }
  const h = { "content-type": TYPES[extname(file)] || "application/octet-stream", "accept-ranges": "bytes", "cache-control": "no-store", ...ISOLATE };
  const count = (n) => { const k = (sent[p] ||= { bytes: 0, requests: 0 }); k.bytes += n; k.requests++; };
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
  if (m) { const a = +m[1], b = m[2] ? Math.min(+m[2], st.size - 1) : st.size - 1;
    if (a > b) { res.writeHead(416, { "content-range": `bytes */${st.size}` }).end(); return; }
    res.writeHead(206, { ...h, "content-range": `bytes ${a}-${b}/${st.size}`, "content-length": b - a + 1 }); if (req.method === "HEAD") return res.end(); count(b - a + 1); if (p.endsWith(".erofs")) order.push([a, b]); createReadStream(file, { start: a, end: b }).pipe(res); }
  else { res.writeHead(200, { ...h, "content-length": st.size }); if (req.method === "HEAD") return res.end(); count(st.size); createReadStream(file).pipe(res); }
});
// The relay for tests and development, at /wisp/ (a page opened with ?relay=/wisp/ uses it). Visitors of the public site run
// relay/relay.mjs themselves; this is the same code, answering this server's own pages only.
const relay = createRelay({ origins: [...ORIGINS] });
server.on("upgrade", (req, socket, head) => {
  if (agentLab || !req.url.startsWith("/wisp/") || !HOSTS.has(req.headers.host) || req.headers.origin !== `http://${req.headers.host}`) { socket.end("HTTP/1.1 403 Forbidden\r\n\r\n"); return; }
  relay.upgrade(req, socket, head);
});
server.listen(PORT, "127.0.0.1", () => console.log(`unomarchy on http://localhost:${PORT}`));
