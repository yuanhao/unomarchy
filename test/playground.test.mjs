// Run with IMG=arch-next.erofs node test/playground.test.mjs.
// Use COMPACT_PACK=1 only if the matching sidecar is installed.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { launchBrowser } from "./browser.mjs";
import { lessons, nextLesson } from "../site/lessons.mjs";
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
  const errors = [];
  async function openPage(options) {
    const context = await browser.newContext(options);
    // Copy the actual link, without overwriting the developer's clipboard.
    await context.addInitScript(() => {
      let value = "";
      Object.defineProperty(navigator, "clipboard", { value: {
        writeText: async text => { value = text; }, readText: async () => value
      } });
    });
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
    return page;
  }
  let page = await openPage({ viewport: {width: 1330, height: 800} });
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
  const step = n => wait(n => Number(document.querySelector("#field-guide h2")?.dataset.step) === n, n);
  const state = () => page.evaluate(() => ({
    here: tiler.workspace(),
    windows: tiler.windows().map(w => ({ ...w, full: tiler.frame(w.key).classList.contains("full"),
      floating: tiler.frame(w.key).classList.contains("floating") })),
  }));
  async function incomplete(n) {
    // Let the guide observe a deliberately incorrect action.
    await page.waitForTimeout(330);
    assert.equal(await page.locator("#field-guide h2").getAttribute("data-step"), String(n));
    assert.equal(await page.locator("#field-guide [data-complete]").count(), 0);
  }
  async function complete(id) {
    await wait(() => document.querySelector('#field-guide [data-complete="true"]'));
    assert.equal(await page.evaluate(async slug => (await import("/progress.mjs")).completedLessons().has(slug), id), true);
    const next = nextLesson(id);
    const target = next ? "/play/" + next.slug : "/learn";
    const links = page.locator('#field-guide a[href*="/play/"]');
    assert.equal(await links.count(), next ? 1 : 0);
    const link = next ? links : page.locator('#field-guide a[href*="/learn"]');
    assert.equal(new URL(await link.getAttribute("href"), base).href, base + target + "?track=0");
    const variation = page.locator("#field-guide details");
    assert.equal(await variation.count(), 1);
    await variation.locator("summary").click();
    assert(await variation.locator("p").isVisible());
    console.log("ok", id, "checked, progress saved, next link retains opt-out");
  }
  async function start(id) {
    await visit("/play/" + id);
    await step(1);
    assert.equal((await state()).windows.length, 0);
  }
  async function pair(id) {
    await start(id);
    await press("Alt+Enter"); await step(2);
    await press("Alt+Enter"); await step(3);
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
    await pair(id);
    if (id === "hyprland") {
      const firstLeft = await page.evaluate(() => {
        const win = tiler.windows().find(w => w.focused);
        return tiler.frame(win.key).getBoundingClientRect().x < innerWidth / 3;
      });
      await press(firstLeft ? "Alt+ArrowRight" : "Alt+ArrowLeft");
      await step(4);
    }
    await press("Alt+Digit2");
    if (id === "omarchy") { await step(4); await press("Alt+Digit1"); }
    await complete(id);
    await page.getByText("Copy link", {exact:true}).click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), base + "/play/" + id + "?track=0");
    console.log("ok", id, "keyboard, completion, clean copy");
  }

  await start("workspaces");
  await press("Alt+Enter"); await step(2);
  const original = (await state()).windows[0].key;
  await press("Alt+Digit2"); await step(3);
  await press("Alt+Digit1"); await incomplete(3);
  await press("Alt+Digit2"); await press("Alt+Enter"); await step(4);
  // Still one terminal per workspace, but each task is now in the wrong place.
  async function swapTerminals(from, to) {
    await press("Alt+Shift+Digit3");
    await press("Alt+Digit" + to);
    await press("Alt+Shift+Digit" + from);
    await press("Alt+Digit3");
    await press("Alt+Shift+Digit" + to);
  }
  await swapTerminals(2, 1);
  assert.equal((await state()).windows.find(w => w.ws === 2).key, original);
  await incomplete(4);
  await swapTerminals(1, 2);
  await press("Alt+Digit1"); await step(5);
  await press("Alt+Digit2"); await complete("workspaces");
  const work = await state();
  assert.equal(work.here, 2);
  assert.deepEqual(work.windows.map(w => w.ws).sort(), [1, 2]);
  assert.equal(work.windows.find(w => w.ws === 1).key, original);

  await start("move-windows");
  await press("Alt+Enter"); await step(2);
  const moved = (await state()).windows[0].key;
  // Switching desktops and opening a different terminal is not a move.
  await press("Alt+Digit2"); await press("Alt+Enter");
  await wait(() => tiler.windows().length === 2);
  await incomplete(2);
  await press("Alt+w"); await wait(() => tiler.windows().length === 1);
  await press("Alt+Digit1");
  await press("Alt+Shift+Digit2"); await step(3);
  assert.equal((await state()).windows[0].ws, 2);
  await press("Alt+Digit1"); await step(4);
  await press("Alt+Digit2"); await step(5);
  await press("Alt+Digit1"); await incomplete(5);
  await press("Alt+Digit2"); await press("Alt+Shift+Digit1"); await complete("move-windows");
  const returned = await state();
  assert.equal(returned.here, 1);
  assert.deepEqual(returned.windows.map(w => [w.key, w.ws]), [[moved, 1]]);

  for (const [id, mode, toggle] of [["fullscreen", "full", "Alt+f"], ["floating", "floating", "Alt+t"]]) {
    await pair(id);
    const before = (await state()).windows.map(w => w.key);
    await press("Alt+Digit2"); await incomplete(3);
    await press("Alt+Digit1");
    await press(toggle); await step(4);
    assert.equal((await state()).windows.filter(w => w[mode]).length, 1);
    if (mode === "full") {
      assert.equal(await page.locator("#field-guide").isVisible(), false);
      await press("Alt+Control+f"); // Tiled full screen still hides the other terminal.
      await incomplete(4);
      await press(toggle);
    }
    await press(toggle); await complete(id);
    const after = await state();
    assert.deepEqual(after.windows.map(w => w.key), before);
    assert(after.windows.every(w => !w.full && !w.floating));
    assert(await page.locator("#field-guide").isVisible());
  }

  await start("themes");
  await press("Alt+Control+t");
  await wait(() => window.picker?.opened && window.picker.state.rows.length > 5);
  assert.equal(await page.locator("#field-guide").isVisible(), false, "picker obscured by guide");
  await page.keyboard.type("gruvbox");
  await wait(() => window.picker.state.shown.length === 1);
  await press("Enter");
  await complete("themes");
  await page.locator("#field-guide").waitFor({ state: "visible" });
  console.log("ok theme picker lesson");

  await start("arrange");
  const solution = page.locator("#field-guide details").last();
  assert.equal(await solution.locator("p").count(), 4);
  assert(await solution.locator("p").first().isHidden());
  await solution.locator("summary").click();
  assert(await solution.locator("p").first().isVisible());
  await solution.locator("summary").click();
  await press("Alt+Enter"); await wait(() => tiler.windows().length === 1);
  await incomplete(1);
  await press("Alt+Enter"); await step(2);
  await press("Alt+Shift+Digit2"); await step(3);
  const survivor = (await state()).windows.find(w => w.ws === 1).key;
  await press("Alt+Digit1"); await incomplete(3);
  await press("Alt+Digit2"); await press("Alt+w"); await step(4);
  await press("Alt+Digit1"); await complete("arrange");
  assert.deepEqual((await state()).windows.map(w => w.key), [survivor]);
  const completed = await page.evaluate(async () => [...(await import("/progress.mjs")).completedLessons()]);
  assert.deepEqual(completed.sort(), lessons.filter(l => l.track === "omarchy").map(l => l.slug).sort());

  const chosen = process.env.ALL_THEMES === "1" ? themes : themes.filter(t => t.slug === "gruvbox");
  for (const theme of chosen) {
    await visit("/try/" + theme.slug);
    assert.equal(await page.locator("#field-guide h2").textContent(), theme.name);
    const full = page.getByRole("link",{name:"Open in Hyprland"});
    assert.equal(await full.getAttribute("href"),base+"/hyprland/"+theme.slug+"?track=0");
    await wait(() => window.tiler.windows().some(w => w.appId === "foot") && window.mark.wallpaper);
    assert.equal(await page.evaluate(async () => (await sh("cat ~/.local/state/omarchy/current/theme.name")).trim()), theme.slug);
    console.log("ok theme", theme.slug, "terminal and wallpaper");
  }
  await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("kwdisk");
    await dir.getFileHandle("preserve");
  });
  assert.equal(await page.evaluate(() => localStorage.getItem("unomarchy.wipe")), "1");

  // Give the phone its own profile. No completion from the desktop run
  // should let the phone finish without changing the guest windows.
  await page.context().close();
  page = await openPage({
    viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148"
  });
  async function tap(...keys) {
    for (const key of keys) {
      const button = page.locator("#touch-keys").getByText(key, { exact: true });
      await button.waitFor({ state: "visible" });
      assert(await button.evaluate(el => {
        const r = el.getBoundingClientRect();
        return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight &&
          el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }), key + " clipped or covered at 320px");
      await button.tap();
    }
  }
  await start("fullscreen");
  await tap("Super", "Enter"); await step(2);
  await tap("Super", "Enter"); await step(3);
  assert.match(await page.locator("#field-guide p").first().innerText(), /Super \+ F/);
  await tap("Super", "F"); await step(4);
  assert(await page.locator("#field-guide").isHidden());
  await tap("Super", "F"); await complete("fullscreen");
  assert(await page.locator("#field-guide").isVisible());

  await start("move-windows");
  await tap("Super", "Enter"); await step(2);
  const mobileKey = (await state()).windows[0].key;
  await tap("Super", "Shift", "2"); await step(3);
  await tap("Super", "1"); await step(4);
  await tap("Super", "2"); await step(5);
  await tap("Super", "Shift", "1"); await complete("move-windows");
  assert.deepEqual((await state()).windows.map(w => [w.key, w.ws]), [[mobileKey, 1]]);
  console.log("ok 320px phone completes full screen and move lessons using touch keys");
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
