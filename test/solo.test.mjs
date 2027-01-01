// Real Linux apps, through the same links and controls a visitor uses. Requires
// the Arch image. Run IMG=arch.erofs node test/solo.test.mjs.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { launchBrowser } from "./browser.mjs";

const PORT = process.env.PORT || "8954";
const IMAGE = process.env.IMG || "arch.erofs";
const origin = "http://127.0.0.1:" + PORT;
const server = spawn(process.execPath, [fileURLToPath(new URL("../serve.mjs", import.meta.url))], {
  env: { ...process.env, PORT, IMAGE }, stdio: ["ignore", "pipe", "inherit"]
});

let browser, page;
const failures = [];
const wide = { width: 1080, height: 690 };

async function open(path, app) {
  // Desktop flags must have no effect on a disposable app.
  const response = await page.goto(origin + path + "?track=0&keep=1&relay=/wisp/&image=missing.erofs");
  assert.equal(response.status(), 200);
  await page.waitForFunction(() => document.getElementById("waiting").hidden, null, { timeout: 180000 });
  await page.locator("#surface canvas").first().waitFor({ state: "visible" });
  assert.equal(await page.locator("nav [aria-current]").getAttribute("href"), "/app/" + app);
  assert.equal(await page.locator("#tutorial").count(), 0);
  assert.equal(await page.locator("#help").getAttribute("href"),"/learn");
  assert.match(await page.locator("#sessionState").textContent(), /Temporary/);
}

// Playwright's type() can produce ":" without a physical Shift press. Foot
// receives keyboard scan codes, so press the physical combinations explicitly.
async function enter(text) {
  const combos = { ":": "Shift+Semicolon", "(": "Shift+Digit9", "*": "Shift+Digit8", ")": "Shift+Digit0" };
  for (const key of text) await page.keyboard.press(combos[key] || key);
  await page.keyboard.press("Enter");
}

try {
  await new Promise((resolve, reject) => {
    server.stdout.once("data", resolve);
    server.once("error", reject);
    server.once("exit", code => reject(Error("Server stopped before listening: " + code)));
  });
  browser = await launchBrowser();
  page = await browser.newPage({ viewport: wide, hasTouch: true });
  await page.addInitScript(() => {
    let value = "";
    Object.defineProperty(navigator, "clipboard", { value: {
      writeText: async text => { value = text; }, readText: async () => value
    } });
  });
  page.on("pageerror", error => failures.push(error.message));
  page.on("websocket", ws => failures.push(ws.url()));
  page.on("request", req => {
    const url = new URL(req.url());
    if (/^https?:$/.test(url.protocol) && url.origin !== origin) failures.push(url.origin);
    if (url.pathname.endsWith(".erofs") && url.pathname !== "/" + IMAGE) failures.push(url.pathname);
    if (url.pathname.endsWith(".pack") && !url.pathname.endsWith(".solo.pack")) failures.push(url.pathname);
  });
  assert.equal((await page.request.get(origin + "/app/unknown")).status(), 404);

  for (const [app, quit] of [["terminal", "exit"], ["vim", ":q"], ["python", "exit()"]]) {
    await open("/app/" + app, app);
    if (app === "terminal") {
      let prompted = false;
      page.once("dialog", async dialog => {
        prompted = dialog.type() === "confirm";
        await dialog.dismiss();
      });
      await page.click("#restart");
      assert(prompted);
      const focused = () => document.querySelector("#surface").contains(document.activeElement);
      await page.waitForFunction(focused);
      await page.click("#share");
      await page.waitForFunction(focused);
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), origin + "/app/terminal?track=0");
      console.log("ok  cancelled reset and link copy return keyboard focus to Linux");
    }
    await page.setViewportSize({ width: 390, height: 790 });
    await page.waitForFunction(() => document.querySelector("#surface canvas").getBoundingClientRect().width <= 390);
    await page.setViewportSize(wide);
    await enter(quit);
    await page.locator("#retry").waitFor();
    assert.match(await page.locator("#stage").textContent(), /closed/);
    console.log("ok  " + app + " starts and exits from the keyboard");
  }

  assert.deepEqual(failures, []);
  console.log("ok  fresh session, no unexpected requests or page errors");
} finally {
  server.kill();
  await browser?.close();
}
