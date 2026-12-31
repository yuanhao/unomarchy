// IMG=arch-next.erofs node test/touch-keys.test.mjs
// Exercise the real desktop and Linux prompt without a physical keyboard.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { launchBrowser } from "./browser.mjs";

const port = process.env.PORT || "8956", base = "http://127.0.0.1:" + port;
const server = spawn(process.execPath, [fileURLToPath(new URL("../serve.mjs", import.meta.url))], {
  env: { ...process.env, PORT: port, IMAGE: process.env.IMG || "arch.erofs" },
  stdio: ["ignore", "pipe", "inherit"]
});
let browser;
try {
  await new Promise((resolve, reject) => {
    server.stdout.once("data", resolve);
    server.once("error", reject);
    server.once("exit", () => reject(Error("Preview failed to start")));
  });
  browser = await launchBrowser();
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    deviceScaleFactor: 3, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148"
  });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.route(url => /^https?:$/.test(url.protocol) && (url.origin !== base || url.pathname === "/geo"),
    route => route.abort("blockedbyclient"));
  const bar = page.locator("#touch-keys");
  const key = name => bar.getByText(name, { exact: true });
  const wait = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 90000 });
  const step = text => wait(t => document.querySelector("#field-guide h2")?.textContent.includes(t), text);
  async function tap(...names) {
    for (const name of names) await key(name).tap();
    assert.equal(await bar.locator('[aria-pressed="true"]').count(), 0, names.join(" + ") + " stayed active");
  }
  async function visit(path) {
    await page.goto(base + path + "?track=0");
    await bar.waitFor({ timeout: 120000 });
    for (const name of ["Ctrl", "Shift", "Esc", "Tab", "Enter", "ABC"]) {
      assert.ok(await key(name).evaluate(el => {
        const r = el.getBoundingClientRect();
        return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight &&
          el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }), name + " is clipped or covered");
    }
    assert.ok(await bar.evaluate(el => el.scrollWidth <= el.clientWidth), "Shortcut bar overflows");
  }

  async function tapTerminal(selector) {
    // The mouse event Safari generates after touchend used to return focus
    // to the canvas. Catch that even if this browser never moves focus.
    await page.evaluate(() => {
      window.terminalTap = { mouse: false, cancelled: false };
      window.addEventListener("touchend", e => { window.terminalTap.cancelled = e.defaultPrevented; }, { once: true });
      window.addEventListener("mousedown", () => { window.terminalTap.mouse = true; }, { once: true });
    });
    const canvas = page.locator(selector).first();
    // Hit the first prompt near the top left. A center tap misses guide
    // overlays, and does not check the area people actually try to edit.
    await canvas.tap({ position: { x: 45, y: 22 } });
    await wait(() => document.activeElement?.dataset.soft === "1" && document.activeElement.inputMode === "text");
    assert.deepEqual(await page.evaluate(() => window.terminalTap), { mouse: false, cancelled: true });
  }
  async function keyboardCycle(selector) {
    // Animate the visual viewport without resizing the layout viewport.
    // Count actual Linux output changes, separate from the shortcut bar.
    const sizes = await page.evaluate(async () => {
      const area = document.querySelector("#desktop, #surface");
      const heights = new Set([area.clientHeight]);
      const observer = new ResizeObserver(() => heights.add(area.clientHeight));
      observer.observe(area);
      for (let h = 20; h <= 340; h += 20) {
        Object.defineProperty(visualViewport, "height", { value: innerHeight - h, configurable: true });
        visualViewport.dispatchEvent(new Event("resize"));
        await new Promise(resolve => requestAnimationFrame(resolve));
      }
      await new Promise(resolve => setTimeout(resolve, 300));
      observer.disconnect();
      return [...heights];
    });
    assert.equal(sizes.length, 2, "Resize the guest only once during keyboard animation: " + sizes);
    assert.equal(await bar.evaluate(el => el.getBoundingClientRect().bottom), 504);
    await page.evaluate(() => {
      window.lostFocus = false;
      document.activeElement.addEventListener("blur", () => { window.lostFocus = true; }, { once: true });
    });
    await tapTerminal(selector);
    assert.equal(await page.evaluate(() => window.lostFocus), false, "Repeated tap dropped focus");
    await key("ABC").tap();
    await page.evaluate(() => {
      delete visualViewport.height;
      visualViewport.dispatchEvent(new Event("resize"));
    });
    await wait(() => !document.body.classList.contains("typing"));
    await tapTerminal(selector);
    await wait(() => document.activeElement.dataset.soft === "1");
  }
  await visit("/play/omarchy");
  await step("1/4");
  // A stale landscape width can make a portrait browser zoom out,
  // including its shortcut bar. Check the actual layout after rotation.
  for (const [width, height] of [[844, 390], [320, 568], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await wait(w => innerWidth === w && document.querySelector("#touch-keys").clientWidth === w, width);
  }
  await tap("Super", "Enter"); await step("2/4");
  assert.equal(await page.evaluate(() => window.wl.output.state().scale), 2);
  await tapTerminal("#desktop .tile.active canvas");
  await keyboardCycle("#desktop .tile.active canvas");
  await tap("Super", "Enter"); await step("3/4");
  await tap("Super", "2"); await step("4/4");
  await tap("Super", "1"); await step("Lesson complete");
  await tap("Super", "Space"); await wait(() => window.menu.opened);
  await tap("Esc"); await wait(() => !window.menu.opened);
  await tap("Super", "Ctrl", "T"); await wait(() => window.picker.opened && window.picker.state.rows.length > 0);
  await tap("Esc"); await wait(() => !window.picker.opened);
  console.log("ok  touch-only desktop tour, menu and theme picker");

  await visit("/play/hyprland");
  await tap("Super", "Enter"); await step("2/4");
  await tap("Super", "Enter"); await step("3/4");
  assert.match(await page.locator("#field-guide p[aria-live]").innerText(), /Super . ↑/);
  await tap("Super", "↑"); await step("4/4");
  await tap("Super", "2"); await step("Lesson complete");
  console.log("ok  portrait tiling lesson follows stacked terminals");

  await visit("/app/terminal");
  await tapTerminal("#surface canvas");
  await keyboardCycle("#surface canvas");
  console.log("ok  repeated taps at both prompts, keyboard dismissal and one guest resize");
  await key("Ctrl").tap();
  await key("Ctrl").tap();
  assert.equal(await key("Ctrl").getAttribute("aria-pressed"), "false");
  // Ctrl+D exits Bash only if Ctrl+U cleared the line. insertText exercises
  // mobile keyboards that deliver text without a hardware key code.
  await page.keyboard.insertText("unfinished");
  await key("Ctrl").tap();
  assert.equal(await key("Ctrl").getAttribute("aria-pressed"), "true");
  await page.keyboard.insertText("u");
  assert.equal(await key("Ctrl").getAttribute("aria-pressed"), "false");
  await tap("Ctrl", "D");
  await page.locator("#retry").waitFor();
  assert.match(await page.locator("#stage").textContent(), /Terminal closed/);
  console.log("ok  touch Ctrl with soft input, then Ctrl+D at the Linux prompt");

  await visit("/app/terminal");
  await key("Ctrl").tap();
  await key("ABC").tap();
  await wait(() => document.activeElement?.dataset.soft === "1");
  assert.equal(await key("Ctrl").getAttribute("aria-pressed"), "true");
  await page.keyboard.insertText("u");
  await page.keyboard.insertText("unfinished");
  await tap("Ctrl", "C");
  // Bash discards queued input during an interrupt. Wait for a fresh prompt.
  await page.waitForTimeout(350);
  assert.ok(await bar.isVisible());
  await tap("Ctrl", "D");
  await page.locator("#retry").waitFor();
  assert.match(await page.locator("#stage").textContent(), /Terminal closed with exit status 130/);
  assert.deepEqual(errors, []);
  console.log("ok  Ctrl+C interrupts the line, Ctrl+D closes the shell with its last status");
} finally {
  server.kill();
  await browser?.close();
}
