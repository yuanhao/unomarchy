// Local smoke test and paired transfer comparison. Build regular, compact and
// solo packs for the same image first. Uses disposable browser profiles only.
import { once } from "node:events";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { launchBrowser } from "../test/browser.mjs";

const image = process.argv[2] || "arch.erofs";
if (!/^[\w-]+\.erofs$/.test(image)) throw Error("Expected an image name");
const PORT = process.env.PORT || "28765";
const origin = "http://127.0.0.1:" + PORT;
const server = spawn(process.execPath, ["serve.mjs"], {
  cwd: new URL("../", import.meta.url),
  env: { ...process.env, PORT, IMAGE: image, SOLO_PACK: "1" },
  stdio: ["ignore", "pipe", "inherit"]
});
const stats = async () => (await fetch(origin + "/stats")).json();
let browser;
try {
  const started = await Promise.race([once(server.stdout, "data").then(() => true), once(server, "exit").then(() => false)]);
  if (!started) throw Error("Unable to start test server");
  browser = await launchBrowser();
  for (const mode of ["fast", "compact", "compact", "fast", "solo"]) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    let before = await stats();
    const desktop = "/desktop?keep=0&net=0&warm=0";
    const paths = mode === "solo" ? ["/app/terminal", "/app/vim", "/app/python"] : [desktop, desktop];
    for (const [visit, path] of paths.entries()) {
      const page = await context.newPage();
      await page.route("**/*", route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin || url.pathname === "/geo") return route.abort();
        if (url.pathname === "/config.js") return route.fulfill({
          contentType: "text/javascript",
          body: "window.UNOMARCHY_IMAGE=" + JSON.stringify(image) +
            ";window.UNOMARCHY_SOLO_PACK=true;window.UNOMARCHY_COMPACT_PACK=" + (mode === "compact")
        });
        return route.continue();
      });
      await page.goto(origin + path);
      if (mode === "solo") {
        await page.waitForFunction(() => document.getElementById("waiting")?.hidden, null, { timeout: 90000 });
      } else {
        await page.waitForFunction(() => window.bootErr || (window.readyMs && window.mark.icons && window.mark.wallpaper),
          null, { timeout: 180000 });
        const error = await page.evaluate(() => window.bootErr);
        if (error) throw Error(error);
        await page.keyboard.press("Alt+Enter");
        await page.waitForFunction(() => window.mark.window, null, { timeout: 30000 });
      }
      const timing = await page.evaluate(() => window.mark ? { ready: window.mark.ready, terminal: window.mark.window }
        : { appReady: Math.round(performance.now()) });
      await page.waitForTimeout(500);
      const after = await stats();
      const delta = key => (after[key]?.bytes || 0) - (before[key]?.bytes || 0);
      const pack = "/" + image.replace(/\.erofs$/, "." + mode + ".pack");
      const packs = Object.keys(after).filter(k => k.endsWith(".pack") && delta(k) > 0);
      assert.deepEqual(packs, visit ? [] : [pack], "unexpected pack download");
      console.log(JSON.stringify({ mode, path, visit, ...timing, packBytes: delta(pack), rangeBytes: delta("/" + image) }));
      before = after;
      await page.close();
    }
    await context.close();
  }
} finally { await browser?.close(); server.kill(); }
