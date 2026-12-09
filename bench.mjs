// node bench.mjs   Boot, desktop start and a few guest timings, for comparing unkernel versions.
import { chromium } from "./node_modules/playwright/index.mjs";
const b = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }), p = await b.newPage({ viewport: { width: 1300, height: 950 } });
p.on("pageerror", (e) => console.log("PAGEERR", e.message.slice(0, 300)));
await p.goto("http://localhost:8790/"); await p.waitForFunction(() => !document.getElementById("go").disabled || window.bootErr, null, { timeout: 180000 });
console.log("boot ms:", await p.evaluate(() => window.bootErr || window.bootMs));
await p.click("#go"); await p.waitForFunction(() => /desktop started/.test(document.getElementById("st").textContent), null, { timeout: 240000 });
console.log((await p.textContent("#st")).split("·")[0]);
const sh = (c) => p.evaluate(async (c) => { const r = await window.sh(c, 240000), d = new TextDecoder(), s = (x) => (typeof x === "string" ? x : d.decode(x)); return s(r.stdout) + s(r.stderr); }, c);
await p.waitForTimeout(8000);
console.log(await sh(`uname -r; nproc; t() { s=$(date +%s%N); "$@" >/dev/null 2>&1; echo "$(( ($(date +%s%N)-s)/1000000 )) ms  $*"; }
t python3 -c 'sum(i*i for i in range(2000000))'; t sh -c 'for i in $(seq 300); do /bin/true; done'; t yoyo --version
t timeout 120 chromium --headless --dump-dom https://example.com; t timeout 120 chromium --headless --dump-dom https://example.com
. ~/.desktop-env; s=$(date +%s%N); browser https://example.com; for i in $(seq 300); do hyprctl -j clients | jq -e 'any(.[]; .title|test("Example"))' >/dev/null && break; sleep 0.2; done; echo "$(( ($(date +%s%N)-s)/1000000 )) ms  browser window with the page loaded"; pgrep -c yoyo`));
await b.close();
