// Checks a deployed site: the homepage answers, it reports the expected version, and one machine
// starts (offline, kept nowhere, not counted). Run: node tools/live-check.mjs https://SITE [VERSION]
import { chromium } from "playwright";
const site = (process.argv[2] || "").replace(/\/$/, ""), want = process.argv[3];
if (!site) { console.error("usage: node tools/live-check.mjs https://SITE [VERSION]"); process.exit(2); }
const fail = (m) => { console.error("live check FAILED: " + m); process.exit(1); };

const home = await fetch(site + "/"); if (!home.ok) fail("/ answered " + home.status);
const v = await (await fetch(site + "/version.mjs")).text(), got = /VERSION = "([^"]+)"/.exec(v)?.[1];
if (!got) fail("/version.mjs gives no version");
if (want && got !== want) fail(`the site reports v${got}, expected v${want}`);

const b = await chromium.launch({ args: ["--ignore-gpu-blocklist", "--enable-gpu"] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } }), t0 = Date.now();
try {
  await p.goto(site + "/desktop?keep=0&net=0&track=0", { waitUntil: "commit" });
  await p.waitForFunction(() => window.bootErr || window.readyMs, null, { timeout: 240000 });
  const err = await p.evaluate(() => (window.bootErr ? String(window.bootErr).slice(0, 300) : null));
  if (err) fail("the machine did not start: " + err);
} catch (e) { await b.close(); fail("the machine did not start: " + String(e).slice(0, 300)); }
await b.close();
console.log(`live check passed: v${got}, a machine started in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
