import test from "node:test";
import assert from "node:assert/strict";
import { webActions, addressHistory, browserChoice, previewAddress } from "../site/fast-native.mjs";
import { createTiler } from "../site/fast-wm.mjs";

const origin = "https://unomarchy.com";
test("web preview accepts HTTPS and normalizes typed names", () => {
  assert.equal(previewAddress(" omarchy.org ", origin), "https://omarchy.org/");
  assert.equal(previewAddress("https://example.org/a?b=c#ok",origin),"https://example.org/a?b=c#ok");
});
test("reject non-web schemes, credentials, local addresses and recursive desktop", () => {
  for (const entry of ["", "http://example.org", "file:///tmp/test", "javascript:alert(1)", "data:text/html,hi",
    "https://login:password@example.org","https://unomarchy.com/desktop","https://127.0.0.1",
    "https://[::1]", "https://localhost", "https://foo.local", "https://example.org/\na", "http://127.0.0.1:19042/"])
    assert.equal(previewAddress(entry,origin),null,entry);
});
test("local test server can preview the separate fixture server", () => {
  assert.equal(previewAddress("http://127.0.0.1:19042/blocked","http://127.0.0.1:19041"),"http://127.0.0.1:19042/blocked");
});
test("mixed tiles never send host window IDs to Wayland", t => {
  const box = () => ({ style:{},dataset:{},clientWidth:960,clientHeight:720,classList:{toggle(){},add(){},remove(){}},
    append(){},addEventListener(){},remove(){} });
  for (const [k,v] of Object.entries({document:{createElement:box},addEventListener:()=>{},ResizeObserver:class {observe(){}}})) {
    const old=Object.getOwnPropertyDescriptor(globalThis,k);
    Object.defineProperty(globalThis,k,{configurable:true,value:v});
    t.after(()=>{ if(old)Object.defineProperty(globalThis,k,old);else delete globalThis[k]; });
  }
  const calls=[];
  const log = name => (...args)=>calls.push([name,...args]);
  const tiler = createTiler({container:box()});
  let earlyFocus=0;
  const early={key:"early",element:box(),host:{focus(){earlyFocus++;},close(){tiler.unmount(early);}}};
  tiler.mount(early);
  assert.equal(earlyFocus,1);
  assert.equal(tiler.windows()[0].focused,true);
  tiler.close();
  assert.equal(tiler.windows().length,0);
  tiler.attach({engine:{setTiled:log("tile"),setWindowPosition:log("position"),setVisible:log("visible"),close:log("close")},
    input:{focus:log("focus"),blur:()=>{}},windows:()=>[]});
  const guest={key:"g",element:box(),conn:1,surface:7};
  let focused=0;
  const host={key:"h",element:box(),host:{focus(){focused++},close(){tiler.unmount(host)}}};
  tiler.mount(guest);tiler.mount(host);
  assert.equal(focused,1);
  tiler.fullscreen("fullscreen");tiler.go(2);tiler.go(1);
  assert.ok(focused>1);
  tiler.close();
  assert.equal(tiler.windows().length,1);
  assert.equal(tiler.windows()[0].focused,true);
  tiler.mount(host);tiler.closeAll();
  assert.equal(calls.filter(([op])=>op==="close").length,1);
  assert.ok(calls.every(([,conn,surface])=>conn===1&&surface===7));
});

test("each Web tab has its own submitted URLs and forward history", () => {
  const a = addressHistory(), b = addressHistory();
  assert.equal(a.url, "");
  a.visit("a");
  a.visit("a");
  assert.equal(a.back, false);
  a.visit("b");
  b.visit("c");
  a.move(-1);
  assert.equal(a.url, "a");
  assert.equal(a.forward, true);
  a.move(1);
  assert.equal(a.url, "b");
  a.move(-1);
  a.visit("d");
  assert.equal(a.forward, false);
  a.move(1);
  assert.equal(a.url, "d");
  assert.equal(b.url, "c");
  assert.equal(b.back, false);
});

test("Linux is default, Web is opt-in and unsupported hosts fall back", () => {
  const store = new Map();
  const choice = browserChoice(store, true);
  assert.equal(choice.preferred, "linux");
  assert.equal(choice.save("other"), false);
  assert.equal(store.size, 0);
  assert.equal(choice.save("web"), true);
  const unsupported = browserChoice(store, false);
  assert.equal(unsupported.preferred, "linux");
  assert.equal(unsupported.save("web"), false);
  const next = browserChoice(store, true);
  assert.equal(next.preferred, "web");
  assert.equal(next.save("linux"), true);
  assert.equal(browserChoice(store, true).preferred, "linux");
});

test("unavailable persistence keeps the choice for this session only", () => {
  const store = { get: () => "", set: () => {} };
  const choice = browserChoice(store, true);
  assert.equal(choice.save("web"), false);
  assert.equal(choice.preferred, "web");
  assert.equal(browserChoice(store, true).preferred, "linux");
});

test("Web offers direct navigation before preview and drops stale or unsafe addresses", () => {
  const entered="https://www.google.com/";
  assert.equal(webActions("www.google.com","",origin).url,entered);
  assert.match(webActions(entered,entered,origin).message,/Blank or refused/);
  assert.equal(webActions("example.org",entered,origin).url,"https://example.org/");
  for (const draft of ["", "http://example.org", "javascript:alert(1)", "https://127.0.0.1/"])
    assert.equal(webActions(draft,entered,origin).url,null);
});
