// node bench-screen.mjs   How fast the desktop's screen answers: frames per second, and the time from a
// pointer move or a key press to the first changed frame. GPU=1 asks headless Chromium for the real GPU.
import { chromium } from "./node_modules/playwright/index.mjs";
const args = process.env.GPU ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-webgpu"] : ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
const b = await chromium.launch({ args, headless: !process.env.HEADED }), p = await b.newPage({ viewport: { width: 1300, height: 950 } });
p.on("pageerror", (e) => console.log("PAGEERR", e.message.slice(0, 300)));
await p.goto("http://localhost:8790/?" + (process.env.Q || "")); await p.waitForFunction(() => !document.getElementById("go").disabled || window.bootErr, null, { timeout: 180000 });
await p.click("#go"); await p.waitForFunction(() => /desktop started/.test(document.getElementById("st").textContent), null, { timeout: 240000 });
console.log("renderer:", (await p.textContent("#st")).split("·").pop().trim().slice(0, 110)); await p.waitForTimeout(10000);
const sh = (c) => p.evaluate(async (c) => { const r = await window.sh(c, 120000), d = new TextDecoder(), s = (x) => (typeof x === "string" ? x : d.decode(x)); return s(r.stdout) + s(r.stderr); }, c);
const fps = (ms) => p.evaluate(async (ms) => { const f = window.frames, t = performance.now(); let raf = 0; const stop = t + ms; await new Promise((r) => { const k = () => { raf++; performance.now() < stop ? requestAnimationFrame(k) : r(); }; k(); }); const s = (performance.now() - t) / 1000; return `${((window.frames - f) / s).toFixed(1)} new frames/s (page itself ran at ${(raf / s).toFixed(0)}/s)`; }, ms);
console.log("idle                 :", await fps(4000));
await sh(`. ~/.desktop-env; setsid -f foot -e sh -c 'while :; do seq 1 400; done' >/dev/null 2>&1; sleep 4`);
console.log("terminal scrolling   :", await fps(5000));
await sh(`. ~/.desktop-env; pkill -f 'seq 1 400'; pkill -f 'while :'; sleep 2; setsid -f foot -e cat >/dev/null 2>&1; sleep 4`);
// latency: do something, then watch the canvas each animation frame until its pixels change
const latency = (kind, n) => p.evaluate(async ([kind, n]) => {
  const cv = document.getElementById("c"), ctx = cv.getContext("2d"), ev = window.vm.evdev, out = [];
  const sum = () => { const d = ctx.getImageData(0, 0, cv.width, cv.height).data; let s = 0; for (let i = 0; i < d.length; i += 97) s = (s * 31 + d[i]) | 0; return s; };
  for (let i = 0; i < n; i++) { await new Promise((r) => setTimeout(r, 700)); const before = sum(), t = performance.now();
    if (kind === "pointer") ev.moveTo(0.2 + 0.6 * Math.random(), 0.3 + 0.5 * Math.random()); else { ev.key(30 + (i % 9), true); ev.key(30 + (i % 9), false); }
    let got = null; while (performance.now() - t < 3000) { await new Promise((r) => requestAnimationFrame(r)); if (sum() !== before) { got = performance.now() - t; break; } }
    out.push(got); }
  const ok = out.filter((x) => x !== null).sort((a, b) => a - b); return `median ${ok[ok.length >> 1]?.toFixed(0)} ms, worst ${ok.at(-1)?.toFixed(0)} ms (${ok.length}/${n} seen)`; }, [kind, n]);
console.log("pointer move → screen:", await latency("pointer", 15));
console.log("key press → screen   :", await latency("key", 15));
console.log(await sh(`. ~/.desktop-env; hyprctl -j monitors | jq -c '.[0]|{refreshRate,vrr}'; top -bn1 | head -12 | tail -6 | cut -c1-90`));
await b.close();
