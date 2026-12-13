#!/usr/bin/env node
// unomarchy's relay: the machine in your browser tab reaches the internet through this program,
// running on your own computer. The tab cannot open network connections itself (no web page can),
// so it sends the machine's TCP here over a WebSocket (the Wisp protocol) and this opens them.
//
// Nothing passes through unomarchy's servers: the traffic leaves from your network, as your own
// browser's does. What this program does and does not do:
//   - It listens on this computer only (127.0.0.1), never on your network.
//   - It answers only the unomarchy page (the Origin the browser reports), not other websites.
//   - It refuses addresses inside your own network unless you start it with --lan.
//   - It keeps nothing: no log file, no settings. Close it and it is gone.
//
//   node relay.mjs [--port 7878] [--lan] [--origin https://your-own-copy.example] [--verbose]
import { createServer } from "node:http";
import { server as wisp, logging } from "@mercuryworkshop/wisp-js/server";

export const PORT = 7878, SITE = "https://unomarchy.com";

// A relay: its HTTP server, and `upgrade` for a server that hands it WebSockets itself (serve.mjs).
//   origins: the pages allowed to use it.   lan: also reach private and loopback addresses.
export function createRelay({ origins = [SITE], lan = false, verbose = false, say = () => {} } = {}) {
  const allowed = new Set(origins);
  logging.set_level(verbose ? logging.INFO : logging.WARN);
  Object.assign(wisp.options, {
    allow_private_ips: lan, allow_loopback_ips: lan,   // your router, your other devices, this computer: only with --lan
    allow_udp_streams: false,                           // TCP only (names are looked up here, by this computer)
    parse_real_ip: false,
  });
  let pages = 0;
  const refuse = (socket, code, text) => socket.end(`HTTP/1.1 ${code} ${text}\r\ncontent-type: text/plain\r\nconnection: close\r\n\r\n${text}\n`);
  function upgrade(req, socket, head) {
    if (!allowed.has(req.headers.origin)) return refuse(socket, 403, "This relay answers the unomarchy page only");
    pages++; say(`connected: a machine at ${req.headers.origin} (${pages} open)`);
    socket.once("close", () => { pages--; say(`disconnected (${pages} open)`); });
    wisp.routeRequest(req, socket, head);
  }
  const server = createServer((req, res) => { res.writeHead(200, { "content-type": "text/plain" }); res.end("unomarchy relay: running. It answers the unomarchy page only.\n"); });
  server.on("upgrade", upgrade);
  return { server, upgrade };
}

// Run as a program.
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop())) {
  const args = process.argv.slice(2), has = (f) => args.includes(f), all = (f) => args.flatMap((a, i) => (a === f && args[i + 1] ? [args[i + 1]] : []));
  if (has("--help") || has("-h")) { console.log("unomarchy relay\n  --port N       listen on another port (default 7878)\n  --lan          also let the machine reach your own network and this computer\n  --origin URL   answer another copy of the page (repeatable)\n  --verbose      print each connection"); process.exit(0); }
  const port = +all("--port")[0] || PORT, lan = has("--lan"), origins = [SITE, ...all("--origin").map((o) => o.replace(/\/+$/, ""))];
  const { server } = createRelay({ origins, lan, verbose: has("--verbose"), say: (m) => console.log(`  ${new Date().toTimeString().slice(0, 8)}  ${m}`) });
  server.on("error", (e) => { console.error(e.code === "EADDRINUSE" ? `Port ${port} is taken: is a relay already running? (--port N picks another)` : String(e)); process.exit(1); });
  server.listen(port, "127.0.0.1", () => console.log(`unomarchy relay

  Listening on this computer only: ws://127.0.0.1:${port}/
  Answering: ${origins.join(", ")}
  Your own network: ${lan ? "reachable (--lan)" : "refused (start with --lan to allow it)"}

  The machine in your tab now reaches the internet through this computer.
  Nothing passes through unomarchy's servers. Press Ctrl+C to stop.
`));
}
