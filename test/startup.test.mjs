// Browser navigation and failure cases with no Linux image or live service.
// Serve the real page modules from this checkout and capture analytics locally.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { launchBrowser } from "./browser.mjs";
import { pageFor } from "../site/routes.mjs";

const origin = "https://unomarchy.com";
const browser = await launchBrowser();
try {
  const context = await browser.newContext({ serviceWorkers: "block" });
  const errors = [];
  await context.route("**/*", async route => {
    const url = new URL(route.request().url()), path = pageFor(url.pathname) || url.pathname;
    if (url.origin !== origin || !/^\/[\w./-]+$/.test(path) || path.includes("..")) {
      errors.push("unexpected request to " + url.origin);
      return route.abort();
    }
    const script = body => route.fulfill({ contentType: "text/javascript", body });
    if (path === "/config.js") return script("");
    if (path === "/vendor/unkernel/web.mjs") return script(`
      export function createKernel() {
        if (location.search.includes("slow=")) return new Promise(() => {});
        throw Error("Image unavailable");
      }
      export function createAudioOut() {}
      export function domCodeToLinux() {}
    `);
    if (path === "/vendor/wland/client.mjs") return script("export function createStreamLink() {} export function createWland() {}");
    const contentType = path.endsWith(".html") ? "text/html" : path.endsWith(".css") ? "text/css" :
      path.endsWith(".mjs") ? "text/javascript" : "application/octet-stream";
    const body = await readFile(new URL("../site" + path, import.meta.url));
    await route.fulfill({ body, contentType, headers: {
      "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp"
    } });
  });
  const page = await context.newPage();
  page.on("pageerror", e => errors.push(e.message));
  await page.addInitScript(() => {
    window.events = [];
    window.fetch = async (_, options) => {
      window.events.push(JSON.parse(options.body).event);
      return new Response();
    };
    window.swStats = { chunks: 10, arrived: 3 };
    if (location.pathname.startsWith("/app/") || location.pathname === "/index.html")
      WebAssembly.Suspending = undefined;
  });
  await page.goto(origin + "/app/python");
  await page.waitForFunction(() => document.getElementById("stage").textContent.includes("JSPI"));
  assert.deepEqual(await page.evaluate(() => window.events), ["$pageview", "app_start", "start_failed"]);
  console.log("ok  unsupported app counted as one attempt and one failure");

  await page.goto(origin + "/index.html?track=0");
  await page.getByText("The fast version").click();
  await page.waitForURL(origin + "/desktop?track=0");
  await page.waitForFunction(() => window.bootErr);
  assert.deepEqual(await page.evaluate(() => window.events), []);
  console.log("ok  opt-out survives navigation from the Hyprland desktop");

  for (const [options, expected] of [["keep=0", 1], ["keep=1", 2], ["keep=1&slow=0.01", 2]]) {
    await page.goto(origin + "/desktop?sw=0&track=0&" + options);
    const buttons = page.locator("#boot button");
    await buttons.first().waitFor();
    await page.waitForTimeout(1100); // Two progress updates from the stalled download.
    assert.equal(await buttons.count(), expected);
    if (expected === 1) {
      assert.equal(await buttons.first().textContent(), "Retry");
      assert(await page.locator("#boot a").isVisible());
    }
  }
  console.log("ok  slow and failed boots keep recovery controls visible");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
