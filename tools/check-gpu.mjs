// Start serve.mjs with GPU_CHECK=1. Use a fresh browser context per scale.
import { launchBrowser } from "../test/browser.mjs";
import assert from "node:assert/strict";

const port = Number(process.env.PORT || 19187);
const browser = await launchBrowser();
try {
  for (const deviceScaleFactor of [1, 2]) {
    const page = await browser.newPage({ viewport: { width: 1320, height: 1100 }, deviceScaleFactor });
    console.log("Scale", deviceScaleFactor);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto("http://127.0.0.1:" + port + "/gpu-check");
    await page.waitForSelector("#results", {state:"attached",timeout:5000});
    await page.waitForFunction(() => /FAIL|GPU CHECK COMPLETE/.test(document.querySelector("#results").textContent), null, {timeout: 420000});
    const result = await page.locator("#results").innerText();
    console.log(result);
    assert.match(result, /GPU CHECK COMPLETE/);
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}
