// Measures how the desktop responds, and where the machine's processor time goes.
//   node tools/bench.mjs [image.erofs]        PROFILE=1 adds unkernel's guest profile of the interactions
// Latencies are from the page's own input event to the first changed pixel on its canvas (headless
// Chromium on the real GPU; SOFT=1 for software GL).
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const ROOT = fileURLToPath(new URL("..", import.meta.url)), IMG = process.argv[2] || "arch.erofs", PORT = process.env.PORT || "8798", QS = process.env.QS || "";
const srv = spawn(process.execPath, [ROOT + "serve.mjs"], { env: { ...process.env, PORT }, stdio: ["ignore", "ignore", "inherit"] }); await new Promise((r) => setTimeout(r, 3500));
const b = await chromium.launch({ args: process.env.SOFT ? ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] : ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"] }), p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const sh = (c, ms = 120000) => p.evaluate(([c, ms]) => window.sh(". ~/.desktop-env; " + c, ms), [c, ms]).then((x) => x.trim());
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; }, f0 = (n) => (n < 0 ? "none" : n.toFixed(0));
const out = {};
try {
  await p.goto(`http://localhost:${PORT}/index.html?net=0&sw=0&image=${IMG}${process.env.PROFILE ? "&profile=1000000" : ""}${QS}`);
  await p.waitForFunction(() => window.bootErr || document.body.classList.contains("ready"), null, { timeout: 300000 }); out.readyS = await p.evaluate(() => window.readyMs / 1000);
  await p.evaluate(() => { const cv = document.querySelector("#screen"), o = document.createElement("canvas"), x = o.getContext("2d", { willReadFrequently: true });
    const snap = () => { if (o.width !== cv.width) { o.width = cv.width; o.height = cv.height; } x.drawImage(cv, 0, 0); return x.getImageData(0, 0, o.width, o.height).data; };
    const differ = (a, b) => { if (a.length !== b.length) return true; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) return true; return false; };
    // the next input event of `type` starts a clock; resolves with ms to the first changed pixel, and ms until pixels stopped changing for 400 ms
    window.latency = (type, timeout = 15000) => new Promise((res) => { const base = snap(); cv.addEventListener(type, () => { const t0 = performance.now(); let first = -1, last = 0, prev = base;
      (function loop() { const now = performance.now(), d = snap(); if (differ(d, prev)) { if (first < 0) first = now - t0; last = now - t0; prev = d; }
        if ((first >= 0 && now - t0 - last > 400) || now - t0 > timeout) return res({ first, settled: last }); requestAnimationFrame(loop); })(); }, { once: true, capture: true }); });
    // frames that differ from the one before, per second, over `ms`
    window.changes = (ms) => new Promise((res) => { let prev = snap(), n = 0; const t0 = performance.now(); (function loop() { const d = snap(); if (differ(d, prev)) { n++; prev = d; } if (performance.now() - t0 > ms) return res(n / (ms / 1000)); requestAnimationFrame(loop); })(); }); });
  await p.waitForTimeout(+(process.env.SETTLE || 35000));     // Omarchy's shell is still starting things for half a minute
  const base = process.env.PROFILE ? await p.evaluate(() => window.vm.profile()) : null;
  const chord = async (mods, key) => { for (const m of mods) await p.keyboard.down(m); await p.keyboard.press(key); for (const m of [...mods].reverse()) await p.keyboard.up(m); };
  const timed = async (type, act) => { const l = p.evaluate((t) => window.latency(t), type); await p.waitForTimeout(150); await act(); return l; };
  await p.click("#screen");
  out.terminalOpen = await timed("keydown", () => chord(["Alt"], "Enter")); await p.waitForTimeout(6000);
  const keys = []; for (const ch of "echo benchmark of the keys") { keys.push((await timed("keydown", () => p.keyboard.press(ch === " " ? "Space" : ch))).first); await p.waitForTimeout(120); }
  out.keyToPixel = { median: med(keys), worst: Math.max(...keys), missed: keys.filter((k) => k < 0).length };
  out.enter = await timed("keydown", () => p.keyboard.press("Enter")); await p.waitForTimeout(800);
  const t0 = Date.now(); await p.keyboard.type("seq 3000", { delay: 20 }); const l = p.evaluate(() => window.latency("keydown", 30000)); await p.waitForTimeout(150); await p.keyboard.press("Enter"); out.scroll3000lines = (await l).settled; out.typed = Date.now() - t0;
  out.launcherOpen = await timed("keydown", () => chord(["Alt"], "Space")); await p.waitForTimeout(+(process.env.LWAIT || 1500));
  const lk = []; for (const ch of "term") { lk.push((await timed("keydown", () => p.keyboard.press(ch))).first); await p.waitForTimeout(200); } out.launcherKey = { median: med(lk), worst: Math.max(...lk) };
  await p.keyboard.press("Escape"); await p.waitForTimeout(1500);
  out.secondTerminal = await timed("keydown", () => chord(["Alt"], "Enter")); await p.waitForTimeout(4000);
  out.workspaceSwitch = await timed("keydown", () => chord(["Alt"], "2")); await p.waitForTimeout(1000); out.workspaceBack = await timed("keydown", () => chord(["Alt"], "1")); await p.waitForTimeout(1000);
  // Pointer moves at the display's own rate, made in the page (Playwright's mouse sends only about 30 a second),
  // while counting the frames the machine presents (reading the canvas back every frame costs frames itself).
  const sweep = (ms, y0, amp) => p.evaluate(([ms, y0, amp]) => new Promise((res) => { const cv = document.querySelector("#screen"), r = cv.getBoundingClientRect(); let i = 0, px = 0, py = 0; const t0 = performance.now(), g = window.vm.gl.gpu.stats, n0 = g.presents;
    (function f() { if (performance.now() - t0 > ms) return res((g.presents - n0) / (ms / 1000)); const x = r.left + r.width / 2 + 0.3 * r.width * Math.sin(i / 20), y = r.top + y0 + amp * Math.cos(i / 20); i++;
      cv.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y, movementX: x - px, movementY: y - py, bubbles: true, pointerType: "mouse" })); px = x; py = y; requestAnimationFrame(f); })(); }), [ms, y0, amp]);
  await p.keyboard.down("Alt"); await p.mouse.move(720, 450); await p.mouse.down(); out.dragFps = await sweep(4000, 450, 120); await p.mouse.up(); await p.keyboard.up("Alt"); await p.waitForTimeout(500);
  out.hoverFps = await sweep(3000, 450, 200);
  out.jit = await p.evaluate(() => { const j = window.vm.stats().jit; return { compiled: j.compiled, live: j.live, compileMs: Math.round(j.compileMs) }; });
  console.log(`${IMG}${QS}: ready ${out.readyS.toFixed(1)} s`);
  console.log(`  key to pixel (terminal):  median ${f0(out.keyToPixel.median)} ms, worst ${f0(out.keyToPixel.worst)} ms${out.keyToPixel.missed ? `, ${out.keyToPixel.missed} missed` : ""}`);
  console.log(`  Enter runs a command:     ${f0(out.enter.first)} ms; 3000 lines scrolled in ${f0(out.scroll3000lines)} ms`);
  console.log(`  terminal opens:           first pixel ${f0(out.terminalOpen.first)} ms, settled ${f0(out.terminalOpen.settled)} ms (second: ${f0(out.secondTerminal.first)} / ${f0(out.secondTerminal.settled)})`);
  console.log(`  launcher opens:           first pixel ${f0(out.launcherOpen.first)} ms, settled ${f0(out.launcherOpen.settled)} ms; a key in it: median ${f0(out.launcherKey.median)} ms, worst ${f0(out.launcherKey.worst)} ms`);
  console.log(`  workspace switch:         ${f0(out.workspaceSwitch.first)} / ${f0(out.workspaceSwitch.settled)} ms, back ${f0(out.workspaceBack.first)} / ${f0(out.workspaceBack.settled)} ms`);
  console.log(`  window drag: ${out.dragFps.toFixed(1)} frames/s   pointer over windows: ${out.hoverFps.toFixed(1)} frames/s   jit: ${JSON.stringify(out.jit)}`);
  if (base) { const rep = await p.evaluate(() => window.vm.profile()); const by = (k, list, bl) => { const m = new Map(); for (const r of list || []) m.set(r[k], (m.get(r[k]) || 0) + r.insnSamples); for (const r of bl || []) m.set(r[k], (m.get(r[k]) || 0) - r.insnSamples); return [...m].filter(([, n]) => n > 0).sort((x, y) => y[1] - x[1]); };
    const comm = by("comm", rep.rows, base.rows), files = by("path", rep.files, base.files), tot = comm.reduce((n, [, v]) => n + v, 0);
    console.log(`  processor work during the interactions (${tot} M instructions sampled), by program:`); for (const [k, v] of comm.slice(0, 12)) console.log(`    ${(100 * v / tot).toFixed(1).padStart(5)}%  ${k}`);
    console.log("  by file:"); for (const [k, v] of files.slice(0, 22)) console.log(`    ${(100 * v / tot).toFixed(1).padStart(5)}%  ${k}`);
  }
  if (process.env.JSON_OUT) (await import("node:fs")).writeFileSync(process.env.JSON_OUT, JSON.stringify(out));
} catch (e) { console.log("ERROR", String(e).slice(0, 400)); } finally { await b.close(); srv.kill(); }
