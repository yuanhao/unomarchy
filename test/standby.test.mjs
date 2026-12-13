import test from "node:test";
import assert from "node:assert/strict";
import { standbyBrowser, browserLifecycle } from "../site/fast-performance.mjs";

function setup() {
  const events = [], jobs = [];
  let tick;
  const w = { key: "one", ws: 9, title: "New Tab - Chromium", appId: "chromium" };
  const tiler = {
    current: 1, list: [],
    workspace() { return this.current; },
    occupied() { return this.list.map(x => x.ws); },
    windows() { return this.list; },
    go(n) { this.current = n; }
  };
  const stamp = k => events.push(k);
  const standby = standbyBrowser({
    tiler, stamp, fallback: cmd => events.push("retry " + cmd),
    schedule: fn => { tick = fn; return 1; }, cancel: () => { tick = null; }
  });
  const browser = browserLifecycle({
    out: async cmd => {
      jobs.push(cmd);
      if (cmd.includes("echo eligible")) return "eligible";
      return cmd.includes("--new-window") ? "launched" : "ready";
    },
    requestPack: () => true, visible: () => true, stamp, standby
  });
  function park() {
    assert.equal(standby.mount(w), 9);
    tiler.list.push(w);
    assert.equal(tiler.current, 1);
  }
  return { w, tiler, browser, standby, events, jobs, park, timeout: () => tick?.() };
}
test("a prepared new tab is claimed once on the normal shortcut", async () => {
  const { browser, tiler, park, jobs } = setup();
  await browser.warm();
  assert.equal(browser.phase, "standby");
  assert.equal(jobs.filter(cmd => cmd.includes("--new-window")).length, 1);
  park();
  assert.equal(browser.launch("omarchy-launch-browser"), true);
  assert.equal(tiler.current, 9);
  assert.ok(!browser.launch("exec chromium"));
});
for (const command of ["omarchy-launch-browser --private", "chromium https://example.org", "omarchy-launch-webapp example", "chromium --incognito", "chromium && echo hi"]) {
  test("normal dispatch for " + command, async () => {
    const { browser, tiler, park } = setup();
    await browser.warm(); park();
    assert.ok(!browser.launch(command));
    assert.equal(tiler.current, 1);
  });
}
test("an occupied workspace keeps the existing windowless warmup", async () => {
  const { browser, tiler, jobs } = setup();
  tiler.list.push({ws:9});
  await browser.warm();
  assert.equal(browser.phase, "ready");
  assert.ok(jobs.some(cmd => cmd.includes("--no-startup-window")));
});
test("a manual browser launch during eligibility check wins", async () => {
  const { browser, jobs } = setup();
  const promise = browser.warm();
  assert.ok(!browser.launch("chromium"));
  await promise;
  assert.equal(jobs.length,1);
});
test("early request uses the in-flight window and cancels fallback", async () => {
  const { browser, standby, timeout, events, w } = setup();
  await browser.warm();
  assert.equal(browser.launch("exec chromium"), true);
  assert.equal(standby.mount(w), undefined);
  timeout();
  assert.ok(!events.some(k=>k.startsWith("retry")));
});
test("failed launch releases one early request through normal path", async () => {
  const { standby, timeout, events } = setup();
  const starting = standby.start(async () => "");
  assert.equal(standby.launch("chromium"), true);
  await starting; timeout();
  assert.equal(events.filter(x=>x==="retry chromium").length,1);
});
test("stalled launch retries only once", async () => {
  const { browser, timeout, events } = setup();
  await browser.warm();
  assert.equal(browser.launch("chromium"), true);
  timeout(); timeout();
  assert.equal(events.filter(x=>x==="retry chromium").length,1);
});
for (const state of ["visited","navigated","closed","shared"]) {
  test("leave a " + state + " standby workspace alone", async () => {
    const { browser, standby, tiler, park, w } = setup();
    await browser.warm(); park();
    if (state === "visited") { tiler.go(9); standby.visited(); tiler.go(1); }
    if (state === "navigated") w.title = "Important page - Chromium";
    if (state === "closed") tiler.list.length = 0;
    if (state === "shared") tiler.list.push({ws:9});
    assert.ok(!browser.launch("exec /usr/bin/chromium"));
    assert.equal(tiler.current,1);
  });
}
test("an early untitled window cancels retry without opening a duplicate", async () => {
  const { browser, standby, timeout, events, w } = setup();
  await browser.warm();
  browser.launch("chromium");
  assert.equal(standby.mount({...w,title:"Untitled"}), undefined);
  timeout();
  assert.ok(!events.some(k=>k.startsWith("retry")));
});
test("a workspace that fills during startup is not reused", async () => {
  const { browser, tiler, standby, w } = setup();
  await browser.warm();
  tiler.list.push({ws:9});
  assert.equal(standby.mount(w),undefined);
  assert.ok(!browser.launch("chromium"));
});
