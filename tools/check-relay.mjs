// Run against the same local /wisp/ preview the user opens, in a fresh profile.
import { launchBrowser } from "../test/browser.mjs";
import assert from "node:assert/strict";
import { lookup } from "node:dns/promises";

const port = Number(process.env.PORT || 19186);
const base = new URL("http://127.0.0.1:" + port);
for (const host of ["example.com", "github.com"]) {
  const addresses = await lookup(host, { all: true });
  console.log("Host DNS", host, addresses.map(a => "IPv" + a.family).join(", "));
}
const browser = await launchBrowser();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(new URL("/desktop?keep=0&sw=0&track=0&idle=0&warm=0&relay=/wisp/", base).href);
  await page.waitForFunction(() => window.readyMs || window.bootErr, null, { timeout: 180000 });
  assert.equal(await page.evaluate(() => window.bootErr || window.kept().kept), false);
  const sh = cmd => page.evaluate(cmd => window.sh(cmd), cmd);
  for (const host of ["example.com", "github.com"]) {
    const status = await sh("curl -sS -m 25 -o /dev/null -w '%{http_code}' https://" + host + "/");
    console.log("Guest HTTPS", host, status.trim());
    assert.equal(status.trim(), "200");
  }
  await sh("setsid -f chromium --app=https://example.com/ >/dev/null 2>&1 </dev/null");
  await page.waitForFunction(() => window.tiler.windows().some(w =>
    /chrom/i.test(w.appId) && /Example Domain/.test(w.title)), null, { timeout: 120000 });
  console.log("Guest Chromium loaded Example Domain");
} finally {
  await browser.close();
}
