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
  // Desktop flags must have no effect on a disposable app or exercise.
  const response = await page.goto(origin + path + "?track=0&keep=1&relay=/wisp/&image=missing.erofs");
  assert.equal(response.status(), 200);
  await page.waitForFunction(() => document.getElementById("waiting").hidden, null, { timeout: 180000 });
  await page.locator("#surface canvas").first().waitFor({ state: "visible" });
  assert.equal(await page.locator("nav [aria-current]").getAttribute("href"), "/app/" + app);
  assert.equal(await page.locator("#tutorial").isVisible(), path.startsWith("/play/"));
  assert.match(await page.locator("#sessionState").textContent(), /Temporary/);
}

// Playwright's type() can produce ":" without a physical Shift press. Foot
// receives keyboard scan codes, so press the physical combinations explicitly.
async function enter(text) {
  const combos = { ":": "Shift+Semicolon", "(": "Shift+Digit9", "*": "Shift+Digit8", ")": "Shift+Digit0" };
  for (const key of text) await page.keyboard.press(combos[key] || key);
  await page.keyboard.press("Enter");
}

async function checkWork() {
  await page.locator("#check").click();
  await page.waitForFunction(() => !document.getElementById("check").disabled);
  return page.locator("#continue").isVisible();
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
    await enter(quit);
    await page.locator("#retry").waitFor();
    assert.match(await page.locator("#stage").textContent(), /closed/);
    console.log("ok  " + app + " starts and exits from the keyboard");
  }

  for (const [lesson, app, next, command] of [
    ["linux", "terminal", "paths", "mkdir practice"],
    ["git", "terminal", null, "touch demo/notes.md"],
    ["vim", "vim", "python", ":w"],
    ["python", "python", "git", "check(84 / 2)"]
  ]) {
    await open("/play/" + lesson, app);
    assert.equal(await checkWork(), false, lesson + " passed without work");
    await page.setViewportSize({ width: 390, height: 790 });
    await page.waitForFunction(() => document.querySelector("#surface canvas").getBoundingClientRect().width <= 390);
    if (lesson === "git") {
      await enter("git init demo");
      await enter("cd demo");
      await enter("git status");
      await enter("cd ..");
      assert.equal(await checkWork(), false, "Initializing a repository alone cannot pass");
    }
    if (lesson === "python") {
      await enter("6 * 7");
      await enter("84 / 2");
      // Some browsers allow reading existing progress even when storage is full.
      await page.evaluate(() => {
        const save = Storage.prototype.setItem;
        Storage.prototype.setItem = function(key, value) {
          if (key.startsWith("unomarchy.learn.")) throw new DOMException("Full", "QuotaExceededError");
          return save.call(this, key, value);
        };
      });
    }
    if (lesson === "vim") {
      await page.locator("#surface canvas").first().tap();
      await page.waitForFunction(() => document.activeElement?.dataset.soft === "1");
      await page.keyboard.insertText("ihello");
      await page.tap("#escape");
    }
    await enter(command);
    // The local check can race the first launch of Git on a cold machine.
    const deadline = Date.now() + 20000;
    while (!await checkWork()) {
      if (Date.now() >= deadline) assert.fail(lesson + ": " + await page.locator("#answer").textContent());
      await page.waitForTimeout(250);
    }
    assert.equal(await page.locator("#continue").getAttribute("href"), next ? "/play/" + next : "/learn");
    if (lesson === "python") {
      assert.match(await page.textContent("#answer"), /Lesson complete.*couldn’t save your progress/);
      assert.equal(await page.evaluate(async () => (await import("/progress.mjs")).completedLessons().has("python")), false);
    }
    await page.setViewportSize(wide);
    console.log("ok  " + lesson + " rejects an empty session, then verifies a real result after resize");
  }
  // Wait for Python to exit to prove the last check finished before grading.
  await open("/play/python", "python");
  await enter("check(6 * 7)");
  await enter("check('42')");
  await enter("exit()");
  await page.locator("#retry").waitFor();
  assert.equal(await checkWork(), false, "A string replaced the previous numeric result");
  assert.match(await page.textContent("#answer"), /Use check/);
  console.log("ok  Python accepts equivalent numbers and rejects quoted answers");
  await open("/play/linux", "terminal");
  assert.equal(await checkWork(), false, "The practice directory survived a new session");
  assert.deepEqual(failures, []);
  console.log("ok  fresh session, no unexpected requests or page errors");
} finally {
  server.kill();
  await browser?.close();
}
