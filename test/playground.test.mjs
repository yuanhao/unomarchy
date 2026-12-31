// Run with IMG=arch-next.erofs node test/playground.test.mjs.
// Use COMPACT_PACK=1 only if the matching sidecar is installed.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { launchBrowser } from "./browser.mjs";
import { themes } from "../site/theme-list.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const port = process.env.PORT || "8926", base = "http://127.0.0.1:" + port;
const server = spawn(process.execPath, ["serve.mjs"], { cwd: root, env: { ...process.env, PORT: port, IMAGE: process.env.IMG || "arch.erofs" } });
let browser;
try {
  await new Promise((ok, no) => {
    server.stdout.once("data", ok);
    server.once("exit", () => no(Error("Preview failed to start")));
  });
  browser = await launchBrowser();
  const context = await browser.newContext({ viewport: {width: 1330, height: 800} });
  // Copy the actual link, without overwriting the developer's clipboard.
  await context.addInitScript(() => {
    let value = "";
    Object.defineProperty(navigator, "clipboard", { value: {
      writeText: async text => { value = text; }, readText: async () => value
    } });
  });
  const errors = [];
  // Stop a weather or external lookup before it can leave the test profile.
  // Never log a query, even on a failed assertion.
  await context.route(url => /^https?:$/.test(url.protocol) &&
    (url.origin !== base || url.pathname === "/geo"), async route => {
    const url = new URL(route.request().url());
    errors.push(url.origin === base ? "unexpected location lookup" : "external request to " + url.origin);
    await route.abort("blockedbyclient");
  });
  await context.routeWebSocket(/.*/, ws => {
    errors.push("unexpected relay connection");
    ws.close();
  });
  const page = await context.newPage();
  page.on("pageerror", e => errors.push(e.message));
  page.on("dialog", async d => { errors.push(d.message()); await d.dismiss(); });
  const wait = (fn, arg) => page.waitForFunction(fn, arg, {timeout: 75000});
  const press = key => page.keyboard.press(key);
  async function visit(path) {
    await page.goto(base + path + "?keep=1&wipe=1&relay=1&app=foot&image=missing.erofs&track=0");
    await wait(() => window.bootErr || document.querySelector("#guide-toggle:not([hidden])"));
    assert.equal(await page.evaluate(() => window.bootErr), undefined);
    assert.equal(await page.evaluate(() => window.kept().kept), false);
    assert.equal(await page.locator("#field-guide").isVisible(), true);
    console.log("ready", path, await page.evaluate(() => window.readyMs), "ms");
  }
  async function step(n) {
    await wait(n => document.querySelector("#field-guide h2")?.textContent.includes(n), n);
  }
  // An exercise must not read or overwrite the normal preferences or disk.
  await page.goto(base + "/learn");
  await page.evaluate(async () => {
    localStorage.setItem("unomarchy.super", "meta");
    localStorage.setItem("unomarchy.wipe", "1");
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("kwdisk", { create: true });
    await dir.getFileHandle("preserve", { create:true });
  });
  for (const id of ["omarchy","hyprland"]) {
    await visit("/play/" + id);
    await step("1/4");
    await press("Alt+Enter"); await step("2/4");
    await press("Alt+Enter"); await step("3/4");
    if (id === "hyprland") {
      const firstLeft = await page.evaluate(() => {
        const win = tiler.windows().find(w => w.focused);
        return tiler.frame(win.key).getBoundingClientRect().x < innerWidth / 3;
      });
      await press(firstLeft ? "Alt+ArrowRight" : "Alt+ArrowLeft");
      await step("4/4");
    }
    await press("Alt+Digit2");
    if (id === "omarchy") { await step("4/4"); await press("Alt+Digit1"); }
    await step("Lesson complete");
    await page.getByText("Copy link", {exact:true}).click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), base + "/play/" + id + "?track=0");
    console.log("ok", id, "keyboard, completion, clean copy");
  }

  await visit("/play/themes");
  await press("Alt+Control+t");
  await wait(() => window.picker?.opened && window.picker.state.rows.length > 5);
  assert.equal(await page.locator("#field-guide").isVisible(), false, "picker obscured by guide");
  await page.keyboard.type("gruvbox");
  await wait(() => window.picker.state.shown.length === 1);
  await press("Enter");
  await step("Lesson complete");
  await page.locator("#field-guide").waitFor({ state: "visible" });
  console.log("ok theme picker lesson");

  const chosen = process.env.ALL_THEMES === "1" ? themes : themes.filter(t => t.slug === "gruvbox");
  for (const theme of chosen) {
    await visit("/try/" + theme.slug);
    assert.equal(await page.locator("#field-guide h2").textContent(), theme.name);
    await wait(() => window.tiler.windows().some(w => w.appId === "foot") && window.mark.wallpaper);
    assert.equal(await page.evaluate(async () => (await sh("cat ~/.local/state/omarchy/current/theme.name")).trim()), theme.slug);
    console.log("ok theme", theme.slug, "terminal and wallpaper");
  }
  await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("kwdisk");
    await dir.getFileHandle("preserve");
  });
  assert.equal(await page.evaluate(() => localStorage.getItem("unomarchy.wipe")), "1");
  assert.deepEqual(errors, []);
  console.log("ok existing disk and settings untouched, no uncaught errors or external page requests");
} catch (e) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) console.error(await page.evaluate(() => [location.pathname, document.querySelector("#field-guide")?.innerText, window.tiler?.windows(), window.bootErr, window.picker?.state.shown.map(r => r.path), window.mark]));
  throw e;
} finally {
  await browser?.close();
  server.kill();
}
