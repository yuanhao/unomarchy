// The relay a visitor runs on their own computer: who it answers. Run: node --test test/relay.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { connect } from "node:net";
import { createRelay, PORT, SITE } from "../relay/relay.mjs";

const { server } = createRelay({ origins: [SITE, "http://localhost:8790"] });
let port; before(() => new Promise((r) => server.listen(0, "127.0.0.1", () => { port = server.address().port; r(); }))); after(() => server.close());

// A raw WebSocket upgrade; resolves with the status line and the socket.
const knock = (headers = {}) => new Promise((resolve, reject) => { const s = connect(port, "127.0.0.1", () => {
  s.write(`GET / HTTP/1.1\r\nHost: 127.0.0.1\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n${Object.entries(headers).map(([k, v]) => `${k}: ${v}\r\n`).join("")}\r\n`); });
  s.once("data", (d) => resolve({ status: +String(d).split(" ")[1], socket: s })); s.once("error", reject); });

test("the usual address and site", () => { assert.equal(PORT, 7878); assert.equal(SITE, "https://unomarchy.com"); });
test("a plain request says what this is", async () => { const r = await fetch(`http://127.0.0.1:${port}/`); assert.equal(r.status, 200); assert.match(await r.text(), /unomarchy relay/); });
test("the unomarchy page is answered", async () => { for (const origin of [SITE, "http://localhost:8790"]) { const { status, socket } = await knock({ Origin: origin }); socket.destroy(); assert.equal(status, 101); } });
test("another website, or no Origin at all, is refused", async () => {
  for (const h of [{ Origin: "https://example.com" }, { Origin: "https://unomarchy.com.example.com" }, { Origin: "http://unomarchy.com" }, {}]) { const { status, socket } = await knock(h); socket.destroy(); assert.equal(status, 403); } });

import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

function setupPage(origin, search, saved) {
  const elements = {cmd:{textContent:"sh"}}, sockets = [];
  const document = { getElementById(id) { return elements[id] ??= {style:{},textContent:id==="cmd" ? "sh" : ""}; } };
  const page = readFileSync(new URL("../site/internet.html",import.meta.url),"utf8");
  const script = page.split('<script type="module">')[1].split("</script>")[0].replace(/^import .*$/m,"");
  runInNewContext(script, {
    document, location:{origin,search}, URLSearchParams, track(){}, setTimeout, clearTimeout,
    localStorage:{ getItem:()=>saved, setItem:(key,value)=>{saved=value;} },
    WebSocket:class {
      constructor(url) { sockets.push(url); queueMicrotask(()=>this.onmessage()); }
      close() {}
    }
  });
  return { elements, sockets, saved:()=>saved };
}

test("explicit relay takes priority and the local command includes its exact origin", async () => {
  const addr="ws://127.0.0.1:19081/";
  const p=setupPage("http://127.0.0.1:19080","?relay="+encodeURIComponent(addr),"ws://127.0.0.1:7878/");
  assert.deepEqual(p.sockets,[]);
  assert.match(p.elements.cmd.textContent,/--port 19081 --origin http:\/\/127\.0\.0\.1:19080$/);
  await p.elements.connect.onclick();
  assert.deepEqual(p.sockets,[addr]);
  assert.equal(p.saved(),addr);
  assert.equal(p.elements.state.className,"ok");
});

test("setup respects saved loopback addresses and production defaults",async()=>{
  const addr="ws://localhost:9000/";
  assert.deepEqual(setupPage(SITE,"",addr).sockets,[addr]);
  const p=setupPage(SITE,"");
  await p.elements.connect.onclick();
  assert.deepEqual(p.sockets,["ws://127.0.0.1:7878/"]);
  assert.equal(p.elements.cmd.textContent,"sh");
});

test("setup rejects remote addresses and invalid ports",()=>{
  for(const addr of ["ws://example.org/","ws://localhost:65536/","ws://127.0.0.1:0/","ws://localhost:8888/;echo"]) {
    const p=setupPage(SITE,"?relay="+encodeURIComponent(addr));
    assert.equal(p.elements.connect.disabled,true);
    assert.deepEqual(p.sockets,[]);
  }
});
