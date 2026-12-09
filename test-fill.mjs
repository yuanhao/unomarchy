// node test-fill.mjs   The desktop fills the window and follows a resize; the bar survives it.
import { chromium } from "./node_modules/playwright/index.mjs";
const b = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-webgpu"] }), p = await b.newPage({ viewport: { width: 1500, height: 900 } });
p.on("pageerror", (e) => console.log("PAGEERR", e.message.slice(0, 300)));
await p.goto("http://localhost:8790/"); await p.waitForFunction(() => !document.getElementById("go").disabled, null, { timeout: 180000 });
await p.click("#go"); await p.waitForFunction(() => /desktop started/.test(document.getElementById("st").textContent), null, { timeout: 240000 }); await p.waitForTimeout(12000);
const sh = (c) => p.evaluate(async (c) => { const r = await window.sh(c, 120000), d = new TextDecoder(), s = (x) => (typeof x === "string" ? x : d.decode(x)); return s(r.stdout) + s(r.stderr); }, c);
const state = async () => `${await p.evaluate(() => { const c = document.getElementById("c"), r = c.getBoundingClientRect(); return `window ${innerWidth}x${innerHeight} canvas ${c.width}x${c.height} shown ${r.width}x${r.height} bar ${getComputedStyle(document.getElementById("bar")).display}`; })} guest ${(await sh(`. ~/.desktop-env; hyprctl -j monitors | jq -c '.[0]|[.width,.height]'; hyprctl -j layers | jq -c '[.[].levels[][]?|[.namespace,.w,.h]]'`)).trim().replace(/\n/g, " layers ")}`;
console.log("start :", await state()); await p.screenshot({ path: "shot-fill-1.png" });
await p.setViewportSize({ width: 1100, height: 700 }); await p.waitForTimeout(6000);
console.log("resize:", await state()); await p.screenshot({ path: "shot-fill-2.png" });
await b.close();
