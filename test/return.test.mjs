// A return visit: the boot pack is kept by the service worker, so the second start downloads nothing
// of the system and the machine is the same one. Needs the image and its pack (tools/make-pack.mjs).
//   node test/return.test.mjs          IMG=desktop.erofs for the Debian image
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const ROOT = fileURLToPath(new URL("..", import.meta.url)), PORT = process.env.PORT || "8797", IMG = process.env.IMG || "arch.erofs", U = `http://localhost:${PORT}`;
const srv = spawn(process.execPath, [ROOT + "serve.mjs"], { env: { ...process.env, PORT }, stdio: ["ignore", "ignore", "inherit"] }); await new Promise((r) => setTimeout(r, 3500));
const b = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }), p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
let failed = 0; const check = (name, ok, note = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${name}${note ? `  (${note})` : ""}`); if (!ok) failed++; };
const sent = async () => { const st = await (await fetch(U + "/stats")).json(); return (st["/" + IMG]?.bytes || 0) + (st["/" + IMG.replace(/\.erofs$/, ".pack")]?.bytes || 0); };
const visit = async () => { const t = Date.now(); await p.goto(`${U}/?net=0&image=${IMG}`);
  await p.waitForFunction(() => window.bootErr || document.body.classList.contains("ready"), null, { timeout: 300000 });
  await p.evaluate(() => navigator.serviceWorker?.controller?.postMessage({ type: "stats" })); await p.waitForTimeout(800);
  return { s: (Date.now() - t) / 1000, err: await p.evaluate(() => window.bootErr || ""), sw: await p.evaluate(() => window.swStats || {}),
    id: (await p.evaluate(() => window.sh(". ~/.desktop-env; hyprctl layers | grep -c omarchy-; sha256sum /usr/bin/foot | cut -c1-16"))).trim().replace(/\n/g, " ") }; };
try {
  const a = await visit(), afterFirst = await sent(); check("the first visit starts", !a.err, `${a.s.toFixed(1)} s, ${(afterFirst / 1048576).toFixed(0)} MB downloaded`);
  check("the boot pack was stored", a.sw.state === "stored" && a.sw.chunks > 0, JSON.stringify(a.sw).slice(0, 120));
  const r = await visit(), more = (await sent()) - afterFirst; check("the return visit starts", !r.err, `${r.s.toFixed(1)} s`);
  check("the return visit downloads nothing of the system", more === 0 && r.sw.networkBytes === 0, `${more} bytes`);
  check("it is the same machine", r.id === a.id && /^[1-9]/.test(r.id), r.id);
} catch (e) { check("the run completes", false, String(e).slice(0, 300)); } finally { await b.close(); srv.kill(); }
console.log(failed ? `\n${failed} failed` : "\nall passed"); process.exit(failed ? 1 : 0);
