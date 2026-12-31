// Production-like URL with every outbound request captured in process.
import test from "node:test";
import assert from "node:assert/strict";

test("the tracker excludes private values and respects browser privacy choices", async t => {
  const calls = [], values = new Map(), writes = [];
  t.mock.method(globalThis, "fetch", async (host, opts) => { calls.push({host, ...opts}); });
  const globals = {
    self:globalThis, top:globalThis,
    location: new URL("https://unomarchy.com/play/vim?utm_source=guide&relay=private&app=secret#note"),
    document: Object.assign(new EventTarget(), { referrer: "https://private.example/path" }),
    navigator: { globalPrivacyControl: false },
    localStorage: {
      getItem: key => values.get(key) ?? null,
      setItem(key, value) { values.set(key, value); writes.push(key); }
    }
  };
  for (const [k,v] of Object.entries(globals)) {
    const prev = Object.getOwnPropertyDescriptor(globalThis, k);
    Object.defineProperty(globalThis, k, { value:v, configurable:true, writable:true });
    t.after(() => prev ? Object.defineProperty(globalThis,k,prev) : delete globalThis[k]);
  }
  const enabled = await import("../site/track.mjs?prod");
  enabled.track("lesson_complete", { lesson:"vim", seconds:21.234, file:"private" });
  enabled.track("link_copy", { path:"/app/python", command:"private" });
  enabled.track("not_an_event", {});
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.equal(call.referrerPolicy, "no-referrer");
    assert.equal(call.credentials, "omit");
    assert.doesNotMatch(call.body, /private|secret|#note|utm_source|relay/);
    const payload = JSON.parse(call.body);
    assert.equal(payload.properties.$current_url, "https://unomarchy.com/play/vim");
    assert.equal(payload.properties.channel, "guide");
    assert.equal(payload.distinct_id, values.get("unomarchy.visitor"));
  }
  assert.equal(JSON.parse(calls[0].body).properties.return_days_2_7, false);
  assert.equal(JSON.parse(calls[1].body).properties.target, "/app/python");
  location.search = "?utm_source=learn&text=secret";
  enabled.track("$pageview");
  assert.equal(JSON.parse(calls.at(-1).body).properties.channel, "learn");
  assert.doesNotMatch(calls.at(-1).body, /secret|utm_source/);
  location.hostname = "learn.unomarchy.com";
  (await import("../site/track.mjs?learn-home")).track("$pageview");
  location.hostname = "unomarchy.com";
  writes.length = 0;
  globalThis.top = {};
  enabled.track("lesson_complete", {lesson:"vim", seconds:21});
  globalThis.top = globalThis;
  location.search = "?track=1&track=0&private=secret";
  const disabled = await import("../site/track.mjs?opt-out");
  disabled.track("app_ready");
  assert.equal(disabled.localLink("/app/vim"), "https://unomarchy.com/app/vim?track=0");
  assert.equal(disabled.localLink("https://learn.unomarchy.com/"), "https://learn.unomarchy.com/?track=0");
  for (const url of ["https://example.org/","https://learn.unomarchy.com/other","https://learn.unomarchy.com.evil.example/","http://learn.unomarchy.com/"])
    assert.equal(disabled.localLink(url),url);
  location.search = "";
  navigator.globalPrivacyControl = true;
  (await import("../site/track.mjs?gpc")).track("app_ready");
  navigator.globalPrivacyControl = false;
  location.hostname = "localhost";
  (await import("../site/track.mjs?local")).track("app_ready");
  assert.equal(calls.length, 3);
  assert.deepEqual(writes, []);
});

test("embedded interactions have one ephemeral ID and never include the host or join a saved profile", async t => {
  const calls = [];
  let storageAccesses = 0;
  t.mock.method(globalThis, "fetch", async (host, opts) => calls.push(JSON.parse(opts.body)));
  const globals = {
    location: new URL("https://unomarchy.com/embed/learn/permissions?utm_source=class&data=private"),
    navigator: {globalPrivacyControl:false},
    document: Object.assign(new EventTarget(), {referrer:"https://school.example/students/private"}),
    localStorage: {getItem(){storageAccesses++;return "personal";},setItem(){storageAccesses++;}}
  };
  for (const [k,v] of Object.entries(globals)) {
    const prev = Object.getOwnPropertyDescriptor(globalThis,k);
    Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true});
    t.after(()=>prev?Object.defineProperty(globalThis,k,prev):delete globalThis[k]);
  }
  const card = await import("../site/track.mjs?embed-test");
  card.track("$pageview");
  assert.equal(calls.length,0);
  for (const event of ["embed_launch","embed_ready","embed_complete"]) {
    card.track(event,{mode:"inline",referrer:"private",response:"secret"});
  }
  assert.equal(calls.length,3);
  assert.equal(new Set(calls.map(c=>c.distinct_id)).size,1);
  assert.doesNotMatch(JSON.stringify(calls),/private|personal|school|students|secret|class/);
  for (const {properties:p} of calls) {
    assert.equal(p.target,"/learn/permissions");
    assert.equal(p.channel,"embed");
    assert.equal(p.mode,"inline");
  }
  location.search="?track=1&track=0";
  (await import("../site/track.mjs?embed-optout")).track("embed_launch",{mode:"tab"});
  location.search="";
  navigator.globalPrivacyControl=true;
  (await import("../site/track.mjs?embed-gpc")).track("embed_launch",{mode:"inline"});
  assert.equal(calls.length,3);
  assert.equal(storageAccesses,0);
});
