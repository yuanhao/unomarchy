// node test-phone.mjs   The page as a phone sees it (390x844, touch): portrait desktop, phone-keyboard typing, a tap.
import { chromium, devices } from "./node_modules/playwright/index.mjs";
const b = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const ctx = await b.newContext({ ...devices["Pixel 7"] }), p = await ctx.newPage();
p.on("pageerror", (e) => console.log("PAGEERR", e.message.slice(0, 300)));
await p.goto("http://localhost:8790/"); await p.waitForFunction(() => !document.getElementById("go").disabled || window.bootErr, null, { timeout: 180000 });
console.log("canvas:", await p.evaluate(() => { const c = document.getElementById("c"), r = c.getBoundingClientRect(); return `${c.width}x${c.height} shown ${Math.round(r.width)}x${Math.round(r.height)} in ${innerWidth}x${innerHeight}, page overflow ${document.documentElement.scrollWidth - innerWidth}px`; }));
await p.tap("#go"); await p.waitForFunction(() => /desktop started/.test(document.getElementById("st").textContent), null, { timeout: 240000 });
console.log(await p.textContent("#st")); await p.waitForTimeout(10000);
const sh = (c) => p.evaluate(async (c) => { const r = await window.sh(c, 60000), d = new TextDecoder(), s = (x) => (typeof x === "string" ? x : d.decode(x)); return s(r.stdout) + s(r.stderr); }, c);
console.log("monitor:", (await sh(`. ~/.desktop-env; hyprctl -j monitors | jq -c '.[0]|{width,height}'`)).trim());
await p.tap('[data-k="kb"]'); await p.keyboard.insertText("/Help #1 ~x|"); await p.waitForTimeout(1500);
await p.screenshot({ path: "shot-phone-typed.png" });
await p.tap('[data-k="ctrl"]'); await p.keyboard.insertText("u"); await p.keyboard.insertText("/help"); await p.keyboard.press("Enter"); await p.waitForTimeout(6000);
const r = await p.evaluate(() => { const r = document.getElementById("c").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
await p.touchscreen.tap(r.x + r.w / 2, r.y + r.h / 2); await p.waitForTimeout(800);
console.log("cursor :", (await sh(`. ~/.desktop-env; hyprctl -j cursorpos | jq -c .`)).trim(), "(centre is", 720 / 2, 1280 / 2 + ")");
await p.screenshot({ path: "shot-phone.png" }); await b.close();
