// The relay's door: who gets in, and when it says no. Run: node --test test/relay.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { connect } from "node:net";

process.env.RELAY_SECRET = "s3cret-for-this-test"; process.env.MAX_TABS = "2";
const { server } = await import("../deploy/relay/relay.mjs");
let port; before(() => new Promise((r) => server.listen(0, "127.0.0.1", () => { port = server.address().port; r(); }))); after(() => server.close());

// A raw WebSocket upgrade; resolves with the status line and the socket.
const knock = (path, headers = {}) => new Promise((resolve, reject) => { const s = connect(port, "127.0.0.1", () => {
  s.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n${Object.entries(headers).map(([k, v]) => `${k}: ${v}\r\n`).join("")}\r\n`); });
  s.once("data", (d) => resolve({ status: +String(d).split(" ")[1], socket: s })); s.once("error", reject); });
const ok = { "x-relay-secret": "s3cret-for-this-test" };

test("health answers", async () => { const r = await fetch(`http://127.0.0.1:${port}/health`); assert.equal(r.status, 200); assert.equal((await r.json()).ok, true); });
test("anything but /wisp/ is refused", async () => { const { status, socket } = await knock("/other", ok); socket.destroy(); assert.equal(status, 404); });
test("a request that did not come through the Worker is refused", async () => {
  for (const h of [{}, { "x-relay-secret": "wrong" }]) { const { status, socket } = await knock("/wisp/", { ...h, "x-client": "a" }); socket.destroy(); assert.equal(status, 403); } });
test("a visitor gets two desktops at once, not three; another visitor is not affected; closing frees a place", async () => {
  const a1 = await knock("/wisp/", { ...ok, "x-client": "visitor-a" }), a2 = await knock("/wisp/", { ...ok, "x-client": "visitor-a" });
  assert.equal(a1.status, 101); assert.equal(a2.status, 101);
  const a3 = await knock("/wisp/", { ...ok, "x-client": "visitor-a" }); assert.equal(a3.status, 429); a3.socket.destroy();
  const b1 = await knock("/wisp/", { ...ok, "x-client": "visitor-b" }); assert.equal(b1.status, 101); b1.socket.destroy();
  a1.socket.destroy(); await new Promise((r) => setTimeout(r, 100));
  const a4 = await knock("/wisp/", { ...ok, "x-client": "visitor-a" }); assert.equal(a4.status, 101); a4.socket.destroy(); a2.socket.destroy();
});
