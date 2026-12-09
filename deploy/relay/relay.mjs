// The web relay: the machine in a visitor's tab sends its TCP here over a WebSocket (Wisp), and this
// opens the connections. It runs in a container because a Worker cannot open sockets to addresses on
// Cloudflare's own network, which is where much of the web and most model APIs are.
// It is not an open proxy: the Worker in front admits only visitors that passed its checks and tells
// this server who they are (x-client), and each visitor gets limits here.
import { createServer } from "node:http";
import { server as wisp, logging } from "@mercuryworkshop/wisp-js/server";

const num = (name, d) => (Number.isFinite(+process.env[name]) && process.env[name] !== "" && process.env[name] !== undefined ? +process.env[name] : d);
export const LIMITS = {
  tabs: num("MAX_TABS", 2),                        // WebSockets at once per visitor
  bytesPerHour: num("MAX_MB_PER_HOUR", 1500) * 1048576,   // both directions, per visitor
  sessionMs: num("MAX_SESSION_MIN", 180) * 60000,  // one WebSocket lives this long at most
  streams: num("MAX_STREAMS", 96),                 // TCP connections at once per WebSocket
  streamsPerHost: num("MAX_STREAMS_PER_HOST", 24),
};
logging.set_level(logging.WARN);
Object.assign(wisp.options, {
  allow_private_ips: false, allow_loopback_ips: false,   // nothing inside the host's network
  allow_udp_streams: false,                               // TCP only
  // Mail (no spam from here), and file/remote-desktop/database ports nobody needs from a demo desktop.
  port_blacklist: [25, 465, 587, 2525, 23, 135, 139, 445, 1433, 3306, 3389, 5432, 5900, 6379, 11211, 27017, [6660, 6669]],
  stream_limit_total: LIMITS.streams, stream_limit_per_host: LIMITS.streamsPerHost,
  parse_real_ip: false,
});

// Per visitor: open tabs, and bytes in the current hour.
const visitors = new Map();
const visitor = (id) => { let v = visitors.get(id); if (!v) visitors.set(id, (v = { tabs: 0, bytes: 0, hour: 0 })); const h = Math.floor(Date.now() / 3600000); if (v.hour !== h) { v.hour = h; v.bytes = 0; } return v; };
setInterval(() => { const h = Math.floor(Date.now() / 3600000); for (const [id, v] of visitors) if (!v.tabs && v.hour !== h) visitors.delete(id); }, 600000).unref();

const refuse = (socket, code, text) => socket.end(`HTTP/1.1 ${code} ${text}\r\ncontent-type: text/plain\r\nconnection: close\r\n\r\n${text}\n`);
export const server = createServer((req, res) => {
  if (req.url === "/health") { res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ ok: true, visitors: visitors.size, tabs: [...visitors.values()].reduce((n, v) => n + v.tabs, 0) })); }
  res.writeHead(404).end();
});
// One WebSocket from a visitor: admit it under the limits, count its bytes, hand it to Wisp.
export function upgrade(req, socket, head) {
  if (!req.url.startsWith("/wisp/")) return refuse(socket, 404, "Not Found");
  // The shared secret proves the request came through the Worker, which is the only thing that sets x-client.
  if (process.env.RELAY_SECRET && req.headers["x-relay-secret"] !== process.env.RELAY_SECRET) return refuse(socket, 403, "Forbidden");
  const id = String(req.headers["x-client"] || "anonymous").slice(0, 80), v = visitor(id);
  if (v.tabs >= LIMITS.tabs) return refuse(socket, 429, "Too many desktops open from this address");
  if (v.bytes >= LIMITS.bytesPerHour) return refuse(socket, 429, "Data limit for this hour reached");
  v.tabs++;
  let over = false;
  const count = (n) => { const w = visitor(id); w.bytes += n; if (!over && w.bytes >= LIMITS.bytesPerHour) { over = true; console.warn(`[relay] data limit reached, closing a session`); socket.destroy(); } };
  socket.on("data", (chunk) => count(chunk.length));
  const write = socket.write.bind(socket); socket.write = (chunk, ...rest) => { if (chunk) count(chunk.length); return write(chunk, ...rest); };
  const timer = setTimeout(() => socket.destroy(), LIMITS.sessionMs);
  socket.once("close", () => { clearTimeout(timer); const w = visitors.get(id); if (w) w.tabs = Math.max(0, w.tabs - 1); });
  delete req.headers["x-relay-secret"];
  wisp.routeRequest(req, socket, head);
}
server.on("upgrade", upgrade);
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) server.listen(num("PORT", 8080), "0.0.0.0", () => console.log(`[relay] listening on ${num("PORT", 8080)}`));
