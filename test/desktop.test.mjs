// The page end to end, in a headless browser: boot to Omarchy, keys, typing, clipboard both ways, the
// web from inside and what the relay refuses, resizing, keep and wipe, and the failure messages.
// Run: node test/desktop.test.mjs   (IMG=other.erofs picks an image; ONLY=boot,keep,fail picks parts)
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url)), PORT = process.env.PORT || "8795", IMG = process.env.IMG || "arch.erofs";
const ONLY = new Set((process.env.ONLY || "boot,keep,fail").split(","));
const srv = spawn(process.execPath, [ROOT + "serve.mjs"], { env: { ...process.env, PORT }, stdio: ["ignore", "ignore", "inherit"] });
await new Promise((r) => setTimeout(r, 1200));
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const results = []; let failed = 0;
const check = (name, ok, detail = "") => { results.push([ok, name, detail]); if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? "  (" + detail + ")" : ""}`); };
const url = (qs = "") => `http://localhost:${PORT}/index.html?image=${IMG}${qs}`;
async function open(qs = "", { init } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ["clipboard-read", "clipboard-write"] }), page = await ctx.newPage();
  if (init) await page.addInitScript(init);
  const t = Date.now(); await page.goto(url(qs));
  await page.waitForFunction(() => window.bootErr || document.body.classList.contains("ready"), null, { timeout: 240000 });
  const sh = (c, ms = 60000) => page.evaluate(([c, ms]) => window.sh(c, ms), [c, ms]).then((x) => x.trim());
  return { ctx, page, sh, seconds: (Date.now() - t) / 1000, err: await page.evaluate(() => window.bootErr || "") };
}
const until = async (fn, ms = 30000) => { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => ""); if (v) return v; if (Date.now() > end) return ""; await new Promise((r) => setTimeout(r, 700)); } };

try {
  if (ONLY.has("boot")) {
    const { ctx, page, sh, seconds, err } = await open();
    check("Omarchy is ready", !err, err || `${seconds.toFixed(1)} s`);
    const st = await (await fetch(`http://localhost:${PORT}/stats`)).json();
    const fetched = (st["/" + IMG]?.bytes || 0) + (st["/" + IMG.replace(/\.erofs$/, ".pack")]?.bytes || 0), whole = (await fetch(`http://localhost:${PORT}/${IMG}`, { method: "HEAD" })).headers.get("content-length");
    check("a start downloads well under the whole image", fetched > 0 && fetched < 0.6 * whole, `${(fetched / 1048576).toFixed(0)} of ${(whole / 1048576).toFixed(0)} MB`);
    check("Omarchy's bar and background are drawn", /omarchy-bar/.test(await sh(". ~/.desktop-env; hyprctl layers")) );
    check("the desktop fills the window", (await sh(". ~/.desktop-env; hyprctl -j monitors | jq -r '.[0] | \"\\(.width)x\\(.height)\"'")) === "1280x800");
    // keys: SUPER is Alt by default
    await page.click("#screen"); await page.keyboard.down("Alt"); await page.keyboard.press("Enter"); await page.keyboard.up("Alt");
    const classes = () => sh(". ~/.desktop-env; hyprctl -j clients | jq -r '.[].class' | tr '\\n' ' '");
    check("SUPER+Return opens a terminal", !!(await until(async () => /foot|ghostty|alacritty|kitty/i.test(await classes()))), await classes());
    // The shell's prompt takes a few seconds to come up, longer on some bases: type, and type again if nothing happened.
    let typed = ""; for (let i = 0; i < 4 && !typed; i++) { await page.waitForTimeout(4000); await page.keyboard.type("touch /tmp/typed-ok", { delay: 50 }); await page.keyboard.press("Enter"); typed = await until(() => sh("ls /tmp/typed-ok 2>/dev/null"), 6000); }
    check("typing reaches the terminal", !!typed);
    // clipboard out: the machine copies, this computer's clipboard has it
    await sh(". ~/.desktop-env; printf 'copied in the machine' | wl-copy");
    check("a copy inside reaches this computer's clipboard", !!(await until(() => page.evaluate(async () => (await navigator.clipboard.readText()) === "copied in the machine"), 15000)));
    // clipboard in: this computer's clipboard is pasted with the terminal's paste keys
    await page.evaluate(() => navigator.clipboard.writeText("touch /tmp/pasted-ok")); await page.click("#screen");
    await page.keyboard.down("Control"); await page.keyboard.down("Shift"); await page.keyboard.press("KeyV"); await page.keyboard.up("Shift"); await page.keyboard.up("Control");
    await page.waitForTimeout(2500); await page.keyboard.press("Enter");
    check("a paste brings in this computer's clipboard", !!(await until(() => sh("ls /tmp/pasted-ok 2>/dev/null"), 15000)));
    // the web, and what the relay refuses
    check("the web works from inside", (await sh("curl -sS -m 25 -o /dev/null -w '%{http_code}' https://example.com 2>&1")) === "200");
    check("a private address is refused", !/^[1-5]\d\d$/.test(await sh("curl -sS -m 8 -o /dev/null -w '%{http_code}' http://192.168.1.1/ 2>/dev/null; true")));
    check("this computer's own services are refused", !/^[1-5]\d\d$/.test(await sh(`curl -sS -m 8 -o /dev/null -w '%{http_code}' http://127.0.0.2:${PORT}/ 2>/dev/null; curl -sS -m 8 -o /dev/null -w '%{http_code}' http://localhost.localdomain:${PORT}/ 2>/dev/null; true`).then((x) => x.slice(-3))));
    check("mail ports are refused", /fail|refused|timed out|reset|closed|couldn't|000/i.test(await sh("curl -sS -m 8 smtp://smtp.gmail.com:25 2>&1 | tail -1; true")));
    // size follows the window
    await page.setViewportSize({ width: 1100, height: 700 });
    check("the desktop follows the window's size", !!(await until(async () => (await sh(". ~/.desktop-env; hyprctl -j monitors | jq -r '.[0] | \"\\(.width)x\\(.height)\"'")) === "1100x700", 15000)));
    // Omarchy's own browser shortcut (it launches through systemd-run, which has a stand-in here).
    await sh(". ~/.desktop-env; omarchy-launch-browser >/dev/null 2>&1 &"); const t0b = Date.now();
    const br = await until(() => sh(". ~/.desktop-env; hyprctl -j clients | jq -r '.[] | select(.class | test(\"chrom\"; \"i\")) | .title' | head -1"), 120000);
    check("Omarchy's browser shortcut opens the browser", !!br, `${((Date.now() - t0b) / 1000).toFixed(0)} s`); await sh("pkill -f chromium; true");
    check("the text is 14 px and the pointer is this computer's", /14 px/.test(await sh(". ~/.desktop-env; omarchy-display-text-size | head -1")) && /true/.test(await sh(". ~/.desktop-env; hyprctl getoption cursor:invisible | head -1")) && (await page.evaluate(() => getComputedStyle(document.querySelector("#screen")).cursor)) === "default");
    check("yoyo is installed and in the launcher", /yoyo v/.test(await sh("yoyo --version 2>&1 | head -1")) && !!(await sh("ls /usr/local/share/applications/yoyo.desktop")));
    check("nothing about a model is set by the page", (await sh("env | grep -ci 'api_key\\|openrouter\\|anthropic'; true")) === "0");
    await page.screenshot({ path: ROOT + "test/last-desktop.png" }); await ctx.close();
  }
  if (ONLY.has("keep")) {
    let s = await open("&keep=1&net=0"); await s.sh("echo kept > ~/kept.txt; sync"); await s.page.waitForTimeout(3000); await s.page.reload();
    await s.page.waitForFunction(() => window.bootErr || document.body.classList.contains("ready"), null, { timeout: 240000 });
    check("with keep on, a file survives a reload", (await s.page.evaluate(() => window.sh("cat ~/kept.txt 2>/dev/null"))).trim() === "kept");
    await s.page.goto(url("&net=0")); await s.page.waitForFunction(() => window.bootErr || document.body.classList.contains("ready"), null, { timeout: 240000 });
    check("without keep, the machine is fresh", (await s.page.evaluate(() => window.sh("cat ~/kept.txt 2>/dev/null; true"))).trim() === "");
    s.page.once("dialog", (d) => d.accept()); await s.page.click("#hudBtn"); await s.page.click("#wipe");
    await s.page.waitForFunction(() => !document.body.classList.contains("ready"), null, { timeout: 20000 }).catch(() => {});
    await s.page.goto(url("&keep=1&net=0")); await s.page.waitForFunction(() => window.bootErr || document.body.classList.contains("ready"), null, { timeout: 240000 });
    check("wipe removes the kept machine", (await s.page.evaluate(() => window.sh("cat ~/kept.txt 2>/dev/null; true"))).trim() === "");
    await s.ctx.close();
  }
  if (ONLY.has("fail")) {
    const ctx = await browser.newContext(), page = await ctx.newPage();
    await page.goto(`http://localhost:${PORT}/index.html?image=missing.erofs&net=0`); await page.waitForFunction(() => window.bootErr, null, { timeout: 60000 }).catch(() => {});
    check("a missing image gives a plain message and a retry", await page.evaluate(() => document.getElementById("loading").classList.contains("failed") && getComputedStyle(document.getElementById("retry")).display !== "none"), (await page.textContent("#stage")) + ": " + (await page.textContent("#detail")).slice(0, 80));
    await ctx.close();
    const c2 = await browser.newContext(), p2 = await c2.newPage(); await p2.addInitScript(() => { delete WebAssembly.Suspending; });
    await p2.goto(url("&net=0")); await p2.waitForFunction(() => window.bootErr, null, { timeout: 20000 }).catch(() => {});
    check("an unsupported browser is told so", /cannot run/.test(await p2.textContent("#stage")), (await p2.textContent("#detail")).slice(0, 70)); await c2.close();
    for (const p of ["/package.json", "/.git/config", "/build-image.sh", "/node_modules/unkernel/package.json", "/../etc/passwd", "/deploy/worker.mjs"]) { const r = await fetch(`http://localhost:${PORT}${p}`); if (r.status !== 404) check(`the server does not serve ${p}`, false, String(r.status)); }
    check("the server serves only the page's files", true);
  }
} catch (e) { check("the test ran to the end", false, String(e).slice(0, 300)); }
finally { await browser.close(); srv.kill(); }
console.log(`\n${results.length - failed}/${results.length} passed`); process.exit(failed ? 1 : 0);
