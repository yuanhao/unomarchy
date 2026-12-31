// Production-like URL with every outbound request captured in process.
import test from "node:test";
import assert from "node:assert/strict";

test("the tracker excludes private values and respects browser privacy choices", async t => {
  const calls = [], values = new Map(), writes = [];
  t.mock.method(globalThis, "fetch", async (host, opts) => { calls.push({host, ...opts}); });
  const globals = {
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
  writes.length = 0;
  location.search = "?track=0";
  const disabled = await import("../site/track.mjs?opt-out");
  disabled.track("app_ready");
  assert.equal(disabled.localLink("/app/vim"), "https://unomarchy.com/app/vim?track=0");
  assert.equal(disabled.localLink("https://example.org/"), "https://example.org/");
  location.search = "";
  navigator.globalPrivacyControl = true;
  (await import("../site/track.mjs?gpc")).track("app_ready");
  navigator.globalPrivacyControl = false;
  location.hostname = "localhost";
  (await import("../site/track.mjs?local")).track("app_ready");
  assert.equal(calls.length, 2);
  assert.deepEqual(writes, []);
});
