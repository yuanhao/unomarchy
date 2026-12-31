// PORT=29514 IMG=arch-next.erofs node test/embed-browser.test.mjs
// Omit IMG for the preview and fallback checks without starting Linux.
import assert from "node:assert/strict";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { launchBrowser } from "./browser.mjs";
import { embedCode } from "../site/embed-code.mjs";
import { lessons } from "../site/lessons.mjs";

const port = process.env.PORT || "29514";
const origin = "http://127.0.0.1:" + port;
const root = fileURLToPath(new URL("..", import.meta.url));
const site = spawn(process.execPath, ["serve.mjs"], {
  cwd: root, env: { ...process.env, PORT: port, IMAGE: process.env.IMG || "arch.erofs" }
});
const host = createServer((request, response) => {
  const { pathname, searchParams } = new URL(request.url, "http://localhost");
  if (pathname === "/favicon.ico") return response.writeHead(204).end();
  if (searchParams.has("isolated")) {
    response.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    response.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
  }
  response.setHeader("Content-Type", "text/html");
  if (searchParams.has("deny"))
    response.setHeader("Permissions-Policy", "cross-origin-isolated=(self)");
  const snippet = embedCode(pathname, origin)
    .replace('" loading=', '?track=1&track=0&image=none.erofs&keep=1&relay=1&wipe=1" loading=');
  response.end('<!doctype html><meta charset="utf-8"><style>body{margin:0}</style>' + snippet);
});
let browser;
try {
  await Promise.race([once(site.stdout, "data"), once(site, "exit").then(() => { throw Error("Site failed to start"); })]);
  host.listen(0, "127.0.0.1");
  await once(host, "listening");
  const parent = "http://localhost:" + host.address().port;
  const failures = [], downloads = [];
  browser = await launchBrowser();
  const context = await browser.newContext({ viewport: { width: 680, height: 600 } });
  context.on("request", r => {
    const url = new URL(r.url());
    if (!/^https?:$/.test(url.protocol)) return;
    if (![origin, parent].includes(url.origin)) failures.push(url.origin);
    if (/^\/(vendor\/|config\.js|solo\.mjs)|\.(erofs|pack)$/.test(url.pathname)) downloads.push(url.pathname);
  });
  const page = await context.newPage();
  page.on("pageerror", e => failures.push(e.message));
  page.on("websocket", ws => failures.push(ws.url()));
  const card = page.frameLocator("iframe");
  const current = async () => (await page.locator("iframe").elementHandle()).contentFrame();
  async function visit(path, isolated = false) {
    await page.goto(parent + path + (isolated ? "?isolated" : ""));
    await card.locator("#steps").waitFor();
    assert.equal(await (await current()).evaluate(() => document.referrer), "");
  }
  await visit("/learn/linux");
  assert(await card.locator("#start").isHidden());
  assert.equal(await card.locator("#open").getAttribute("href"), origin + "/play/linux?track=0");
  assert.equal(await card.locator("#open").getAttribute("target"), "_blank");
  const initial = await card.locator("#step").textContent();
  await card.locator("#next").click();
  assert.notEqual(await card.locator("#step").textContent(), initial);
  await card.locator("#previous").click();
  await card.locator("#hint").click();
  assert.notEqual(await card.locator("#step").textContent(), initial);
  await card.locator("#hint").click();
  assert.equal(await card.locator("#step").textContent(), initial);
  const copied = await (await current()).evaluate(async () =>
    (await import("/embed-code.mjs")).embedCode("/learn/linux"));
  assert.ok(copied.includes("/embed/learn/linux?track=0"));
  assert(!copied.includes("wipe="));
  // Test the fallback and window boundary even when there is no image.
  const fallback = origin + "/play/linux?track=0";
  await context.route(fallback, route => route.fulfill({ contentType: "text/html", body: "<p>exercise</p>" }));
  const [tab] = await Promise.all([context.waitForEvent("page"), card.locator("#open").click()]);
  await tab.waitForLoadState();
  assert.equal(tab.url(), fallback);
  assert(await tab.evaluate(() => window.opener === null && document.referrer === ""));
  await tab.close();
  await context.unroute(fallback);
  console.log("ok  ordinary cross-site article, interactive steps, hint and clean new-tab link");

  await page.setViewportSize({ width: 320, height: 560 });
  for (const lesson of lessons) {
    await visit("/learn/" + lesson.slug);
    const frame = await current();
    assert.equal(await frame.evaluate(() => document.documentElement.scrollWidth), 320);
    assert(await frame.evaluate(() => document.querySelector("#card").scrollWidth <= innerWidth));
  }
  await page.setViewportSize({ width: 680, height: 600 });
  await page.goto(parent + "/learn/linux?isolated&deny");
  await card.locator("#steps").waitFor();
  assert(await page.evaluate(() => crossOriginIsolated));
  assert(!(await (await current()).evaluate(() => crossOriginIsolated)));
  assert(await card.locator("#start").isHidden());
  assert.equal(await card.locator("#open").getAttribute("href"), fallback);
  await visit("/learn/omarchy", true);
  assert(await card.locator("#start").isHidden());
  assert.equal(await card.locator("#open").getAttribute("href"), origin + "/play/omarchy?track=0");
  await visit("/app/python", true);
  assert.equal(await card.locator("#open").getAttribute("href"), origin + "/app/python?track=0");
  assert(await card.locator("#start").isVisible());
  await visit("/learn/linux", true);
  assert(await (await current()).evaluate(() => crossOriginIsolated));
  assert.deepEqual(downloads, []);
  assert.deepEqual(failures, []);
  console.log("ok  narrow layout, isolation, app previews, no requests for Linux on load");
  // Missing runtime assets must leave a usable full-page fallback.
  const config = origin + "/config.js";
  await context.route(config, route => route.abort());
  await card.locator("#start").click();
  await card.getByText("Linux couldn’t start here.", { exact: false }).waitFor();
  assert(await card.locator("#open").isVisible());
  assert.equal(await card.locator("#open").getAttribute("href"), fallback);
  await context.unroute(config);
  console.log("ok  unavailable runtime leaves the standalone exercise accessible");

  // Open the card directly (no iframe clipboard restriction) with a slow
  // check. Keep teardown observable even if the server stops returning HTML.
  const kernel = origin + "/vendor/unkernel/web.mjs", wland = origin + "/vendor/wland/client.mjs";
  const script = body => route => route.fulfill({ contentType: "text/javascript", body });
  await page.route(kernel, script(`
    export function createKernel() {
      const shell = Promise.withResolvers();
      window.quit = () => shell.resolve({exitCode: 0});
      return {
        vsock: { listen() {} },
        exec(_, args) {
          if (args[2] === "solo") return shell.promise;
          return new Promise(resolve => { window.finishCheck = () => resolve({exitCode: 0}); });
        },
        async stop() { window.stopped = true; shell.resolve({exitCode: 0}); }
      };
    }
  `));
  await page.route(wland, script(`
    export function createStreamLink() {}
    export function createWland({clipboard, onWindowsChange}) {
      window.bridge = clipboard;
      setTimeout(onWindowsChange);
      return { windows: () => [{ title: "Ready", raise() {} }], dispose() {} };
    }
  `));
  const direct = origin + "/embed/learn/linux?track=0";
  await page.goto(direct);
  await page.route(direct, route => route.fulfill({ status: 204 }));
  await page.locator("#start").evaluate(button => button.click());
  assert(await page.locator("#bench").isHidden());
  await page.click("#start");
  await page.click("#check");
  assert.equal(await page.evaluate(() => window.bridge), false);
  await page.click("#close");
  assert.equal(await page.evaluate(() => window.stopped), true);
  await page.click("#start");
  await page.locator("#check").waitFor();
  await page.evaluate(() => window.finishCheck());
  assert(await page.locator("#check:enabled").isVisible());
  assert.equal(await page.locator("#message").textContent(), "");
  assert.equal(await page.locator("#open").getAttribute("href"), fallback);
  await page.evaluate(() => window.quit());
  await page.getByText("You can still check your work", { exact: false }).waitFor();
  await page.click("#check");
  await page.evaluate(() => window.finishCheck());
  await page.locator("#message.success").waitFor();
  await page.click("#close");
  for (const route of [kernel, wland, direct]) await page.unroute(route);
  assert.deepEqual(failures, []);
  console.log("ok  direct cards disable clipboard, end locally and ignore an old result after restart");
  if (process.env.IMG) {
    await visit("/learn/linux", true);
    await card.locator("#start").click();
    await card.locator("#check").waitFor({ timeout: 95000 });
    await card.locator("#check").click();
    await card.locator("#message:not(:empty)").waitFor();
    assert.match(await card.locator("#message").textContent(), /practice/);
    assert(await card.locator("#check").isVisible());
    await card.locator("#next").click();
    await page.keyboard.type("mkdir practice");
    await page.keyboard.press("Enter");
    // Slow machines can finish mkdir just after the first verification.
    for (let attempt = 0; attempt < 8; attempt++) {
      await card.locator("#check").click();
      await card.locator("#check:enabled").waitFor({ state: "attached" });
      if (await card.locator("#message.success").isVisible()) break;
      await page.waitForTimeout(300);
    }
    assert(await card.locator("#message.success").isVisible());
    assert(downloads.includes("/" + process.env.IMG));
    assert(!downloads.includes("/none.erofs"));
    assert.deepEqual(await (await current()).evaluate(() => Object.keys(localStorage)), []);
    await card.locator("#close").click();
    await card.locator("#start").waitFor();
    assert(await card.locator("#bench").isHidden());
    assert.deepEqual(failures, []);
    assert.equal(page.url(), parent + "/learn/linux?isolated");
    console.log("ok  opt-in inline Linux, verified a real folder, ended without changing host page");

    await visit("/app/terminal", true);
    await card.locator("#start").click();
    await card.locator("#surface canvas").first().waitFor({ timeout: 95000 });
    await card.locator("#stage").waitFor({ state: "hidden" });
    assert(await card.locator("#check").isHidden());
    await page.keyboard.type("exit");
    await page.keyboard.press("Enter");
    await card.getByText("The app closed.", { exact: false }).waitFor();
    assert.deepEqual(failures, []);
    console.log("ok  the standalone terminal starts and exits from the keyboard");
  }
} finally {
  await browser?.close();
  host.close();
  site.kill();
}
