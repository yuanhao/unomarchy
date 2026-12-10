// Where the machine's processor work goes during single interactions (unkernel's guest profiler:
// one sample per 200 000 instructions). node tools/profile.mjs [image.erofs]
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const ROOT = fileURLToPath(new URL("..", import.meta.url)), IMG = process.argv[2] || "arch.erofs", PORT = process.env.PORT || "8799", EVERY = 200000;
const srv = spawn(process.execPath, [ROOT + "serve.mjs"], { env: { ...process.env, PORT }, stdio: ["ignore", "ignore", "inherit"] }); await new Promise((r) => setTimeout(r, 3500));
const b = await chromium.launch({ args: process.env.SOFT ? ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] : ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"] }), p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const chord = async (mods, key) => { for (const m of mods) await p.keyboard.down(m); await p.keyboard.press(key); for (const m of [...mods].reverse()) await p.keyboard.up(m); };
const prof = () => p.evaluate(() => window.vm.profile());
const diff = (a, b, list, key) => { const m = new Map(); for (const r of b[list] || []) m.set(key(r), (m.get(key(r)) || 0) + r.insnSamples); for (const r of a[list] || []) m.set(key(r), (m.get(key(r)) || 0) - r.insnSamples); return [...m].filter(([, n]) => n > 0).sort((x, y) => y[1] - x[1]); };
const phase = async (name, ms, act) => { const a = await prof(), t = Date.now(); await act(); await p.waitForTimeout(ms); const z = await prof(), dt = (Date.now() - t) / 1000;
  const comm = diff(a, z, "rows", (r) => r.comm), files = diff(a, z, "files", (r) => r.path), sites = diff(a, z, "sites", (r) => r.path.split("/").pop() + "+" + r.off), tot = comm.reduce((n, [, v]) => n + v, 0);
  console.log(`\n== ${name}: ${(tot * EVERY / 1e6).toFixed(0)} M instructions in ${dt.toFixed(1)} s (${(tot * EVERY / 1e6 / dt).toFixed(0)} M/s)`);
  console.log("  programs: " + comm.slice(0, 9).map(([k, v]) => `${k} ${(100 * v / tot).toFixed(0)}%`).join(", "));
  console.log("  files:    " + files.slice(0, 9).map(([k, v]) => `${k.split("/").pop()} ${(100 * v / tot).toFixed(0)}%`).join(", "));
  console.log("  sites:    " + sites.slice(0, 8).map(([k, v]) => `${k} ${(100 * v / tot).toFixed(1)}%`).join(", ")); };
try {
  await p.goto(`http://localhost:${PORT}/index.html?net=0&sw=0&image=${IMG}&profile=${EVERY}`);
  await p.waitForFunction(() => window.bootErr || document.body.classList.contains("ready"), null, { timeout: 300000 }); await p.waitForTimeout(35000); await p.click("#screen");
  await phase("idle, 10 s", 10000, async () => {});
  await phase("a terminal opens", 4000, () => chord(["Alt"], "Enter"));
  await phase("40 keys typed in the terminal", 1500, async () => { await p.keyboard.type("echo the quick brown fox jumps over it all", { delay: 60 }); });
  await phase("the launcher opens", 4000, () => chord(["Alt"], "Space"));
  await phase("8 keys typed in the launcher", 3000, async () => { await p.keyboard.type("terminal", { delay: 400 }); });
  await p.keyboard.press("Escape"); await p.waitForTimeout(1500);
  await phase("a window dragged for 5 s", 500, async () => { await p.keyboard.down("Alt"); await p.mouse.move(400, 450); await p.mouse.down(); for (let i = 0; i < 250; i++) { await p.mouse.move(400 + Math.round(250 * Math.sin(i / 16)), 450 + Math.round(120 * Math.cos(i / 16))); await p.waitForTimeout(20); } await p.mouse.up(); await p.keyboard.up("Alt"); });
  await phase("the pointer moved over windows for 5 s", 500, async () => { for (let i = 0; i < 250; i++) { await p.mouse.move(100 + (i * 5) % 1200, 200 + (i * 3) % 600); await p.waitForTimeout(20); } });
} catch (e) { console.log("ERROR", String(e).slice(0, 400)); } finally { await b.close(); srv.kill(); }
