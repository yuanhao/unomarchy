// node test-browser.mjs   Starts the desktop headless, opens Chromium on a real site as a window, screenshots it.
import { chromium } from "./node_modules/playwright/index.mjs";
const b = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }), p = await b.newPage({ viewport: { width: 1300, height: 950 } });
p.on("pageerror", (e) => console.log("PAGEERR", e.message.slice(0, 300)));
await p.goto("http://localhost:8790/"); await p.waitForFunction(() => !document.getElementById("go").disabled, null, { timeout: 180000 });
await p.click("#go"); await p.waitForFunction(() => /desktop started/.test(document.getElementById("st").textContent), null, { timeout: 240000 });
const sh = (c) => p.evaluate(async (c) => { const r = await window.sh(c, 200000), d = new TextDecoder(), s = (x) => (typeof x === "string" ? x : d.decode(x)); return s(r.stdout) + s(r.stderr); }, c);
console.log(await sh(`tail -12 ~/work/YOYO.md | head -3; s=$(date +%s); browser ${process.env.URL || "https://example.com"}; for i in $(seq 120); do . ~/.desktop-env; hyprctl -j clients | jq -e 'any(.[]; .class|test("hrom"))' >/dev/null && break; sleep 1; done; echo "window after $(( $(date +%s)-s ))s"; hyprctl -j clients | jq -c '[.[]|{class,title}]'`));
await p.waitForTimeout(+(process.env.WAIT || 20000));
console.log(await sh(`. ~/.desktop-env; hyprctl -j clients | jq -c '[.[]|{class,title}]'; grep -icE "sandbox|fatal|crash" /tmp/chromium.log; grep -iE "sandbox|fatal|crash" /tmp/chromium.log | head -4 | cut -c1-200`));
await p.screenshot({ path: "shot-browser.png" }); await b.close();
