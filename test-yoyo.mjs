// KEYFILE=path node test-yoyo.mjs "prompt"   Starts the desktop headless on OpenRouter, gives yoyo a prompt, reports whether he is still alive.
import { chromium } from "./node_modules/playwright/index.mjs";
import { readFileSync } from "node:fs";
const b = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }), p = await b.newPage({ viewport: { width: 1300, height: 950 } });
p.on("pageerror", (e) => console.log("PAGEERR", e.message.slice(0, 300)));
p.on("console", (m) => /panic|abort|oom|killed|unreachable|RuntimeError/i.test(m.text()) && console.log("CON", m.text().slice(0, 300)));
const k = readFileSync(process.env.KEYFILE, "utf8").trim(); await p.addInitScript((k) => sessionStorage.setItem("spike-key", k), k);
await p.goto("http://localhost:8790/"); await p.waitForFunction(() => !document.getElementById("go").disabled, null, { timeout: 180000 });
await p.click("#go"); await p.waitForFunction(() => /desktop started/.test(document.getElementById("st").textContent), null, { timeout: 240000 });
const sh = (c) => p.evaluate(async (c) => { const r = await window.sh(c, 200000), d = new TextDecoder(), s = (x) => (typeof x === "string" ? x : d.decode(x)); return s(r.stdout) + s(r.stderr); }, c);
const alive = () => sh(`pgrep -a yoyo | cut -c1-60; echo "foot.log:"; tail -5 /tmp/foot.log | cut -c1-240; echo "dmesg:"; sudo dmesg | grep -iE "oom|killed|segfault|panic|trap" | tail -5`);
await p.waitForTimeout(8000); console.log("before:\n" + await alive());
await p.click("#c"); await p.waitForTimeout(500); await p.keyboard.type(process.argv[2] || "say hi", { delay: 40 }); await p.keyboard.press("Enter");
const total = +(process.env.AFTER || 90000); for (let t = 0; t < total; t += 30000) { await p.waitForTimeout(30000); await p.screenshot({ path: `shot-yoyo-${t / 30000}.png` }); }
console.log("after:\n" + await alive()); console.log(await sh("free -m | head -2")); await b.close();
