// node measure-fetch.mjs   How much of the image a run really downloads. The image is read by range,
// so the file's size is not the download. Starts its own server on PORT (default 8791), boots the
// desktop headless, and prints the bytes served at each stage.   IMAGE=name.erofs picks the image.
import { chromium } from "./node_modules/playwright/index.mjs";
import { spawn } from "node:child_process";
const PORT = process.env.PORT || "8791", base = `http://localhost:${PORT}`;
const srv = spawn(process.execPath, [new URL("serve.mjs", import.meta.url).pathname], { env: { ...process.env, PORT }, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 1500));
const mb = (n) => (n / 1048576).toFixed(1) + " MB";
const stats = async (label) => { const s = await (await fetch(base + "/stats")).json(); const img = Object.entries(s).filter(([k]) => k.endsWith(".erofs"));
  const other = Object.entries(s).filter(([k]) => !k.endsWith(".erofs")).reduce((a, [, v]) => a + v.bytes, 0);
  console.log(`${label}: image ${img.map(([k, v]) => `${k} ${mb(v.bytes)} in ${v.requests} requests`).join(", ") || "0"}; page, kernel and the rest ${mb(other)}`); };
const b = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }), p = await b.newPage({ viewport: { width: 1300, height: 950 } });
try {
  await p.goto(`${base}/?${process.env.IMAGE ? "image=" + process.env.IMAGE : ""}`); await p.waitForFunction(() => !document.getElementById("go").disabled, null, { timeout: 180000 });
  await stats("kernel booted, desktop not started");
  await p.click("#go"); await p.waitForFunction(() => /desktop started/.test(document.getElementById("st").textContent), null, { timeout: 240000 });
  await p.waitForTimeout(+(process.env.SETTLE || 90000));
  await stats("desktop up, bar drawn, yoyo's terminal open");
  const sh = (c) => p.evaluate(async (c) => { const r = await window.sh(c, 200000), d = new TextDecoder(), s = (x) => (typeof x === "string" ? x : d.decode(x)); return s(r.stdout) + s(r.stderr); }, c);
  if (process.env.BROWSER !== "0") {
    console.log((await sh(`s=$(date +%s); browser about:blank; for i in $(seq 150); do . ~/.desktop-env; hyprctl -j clients | jq -e 'any(.[]; .class|test("hrom"))' >/dev/null && break; sleep 1; done; echo "browser window after $(( $(date +%s)-s ))s"`)).trim().split("\n").pop());
    await p.waitForTimeout(15000); await stats("after opening the browser on a blank page");
  }
} finally { await b.close(); srv.kill(); }
