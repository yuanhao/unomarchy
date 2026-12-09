// node probe.mjs '<shell command>' ...   boots the page headless and runs each command in the guest
import { chromium } from "./node_modules/playwright/index.mjs";
const b = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: 1300, height: 950 } });
if (process.env.KEYFILE) { const k = (await import("node:fs")).readFileSync(process.env.KEYFILE, "utf8").trim(); await p.addInitScript((k) => sessionStorage.setItem("spike-key", k), k); }
p.on("pageerror", (e) => console.log("PAGEERR", e.message.slice(0, 300)));
p.on("console", (m) => { const t = m.text(); if (/error|warn|fail|gl|gpu/i.test(t)) console.log("CON", t.slice(0, 240)); });
await p.goto("http://localhost:8790/?" + (process.env.Q || ""));
await p.waitForFunction(() => window.vm || window.bootErr, null, { timeout: 180000 });
console.log("boot", await p.evaluate(() => window.bootErr || window.bootMs + " ms"));
await p.evaluate(async () => { const relay = await (await fetch("/llm-relay.py")).text(); await window.sh(`echo ${btoa(relay)} | base64 -d > /tmp/llm-relay.py`); });
for (const cmd of process.argv.slice(2)) {
  const r = await p.evaluate(async (c) => { try { const r = await window.sh(c, 240000); const d = new TextDecoder(); const s = (x) => typeof x === "string" ? x : d.decode(x); return `exit ${r.code}\n${s(r.stdout)}${s(r.stderr)}`; } catch (e) { return "ERR " + e; } }, cmd);
  console.log(`$ ${cmd}\n${r.slice(0, 5000)}`);
}
if (process.env.TYPE) { await p.click("#c"); await p.waitForTimeout(500); await p.keyboard.type(process.env.TYPE, { delay: 60 }); await p.keyboard.press("Enter"); await p.waitForTimeout(+(process.env.AFTER || 60000)); }
if (process.env.SHOT) { await p.waitForTimeout(+(process.env.WAIT || 3000)); await p.screenshot({ path: process.env.SHOT }); console.log(await p.evaluate(() => ({ frames: window.frames, mode: window.displayMode, drawErr: window.drawErr, gl: window.vm.gl?.status }))); }
await b.close();
