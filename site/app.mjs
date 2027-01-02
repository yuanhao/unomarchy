// unomarchy: the page. It boots a Linux machine in this tab (unkernel), starts Omarchy in it, draws the
// machine's screen on a canvas and sends it the keyboard and pointer. Nothing here knows about AI
// models or keys: agents are set up inside the desktop, over the machine's own network.
import { desktopOptions, experience } from "/routes.mjs";
import { track, localLink } from "/track.mjs";
import { bootWorker } from "/boot-pack.mjs";
import { createKernel, domCodeToLinux } from "/vendor/unkernel/web.mjs";

const $ = (id) => document.getElementById(id);
// Shared theme previews always start an offline, disposable guest. Only
// reviewed themes in the installed Omarchy package can reach the guest.
const session = experience(location.pathname);
const theme = session?.kind === "hyprland" ? session.theme : null;
const q = desktopOptions(session, location.search);
if (theme) {
  track("$pageview");
  track("desktop_start");
  document.title = theme.name + " · Omarchy on Hyprland";
  document.querySelector("#loading .sub").textContent = theme.name + " · Hyprland and Quickshell · Temporary desktop";
  $("settings").hidden = true;
  $("hudBtn").title = "Fullscreen and theme information";
  $("quick").textContent = "Quick preview of " + theme.name;
  $("quick").href = localLink("/try/" + theme.slug);
  $("back").hidden = false;
  $("back").href = localLink("/explore#themes");
}
const cv = $("screen"), ctx = cv.getContext("2d");
const t0 = performance.now();
const even = (n) => Math.max(480, Math.floor(n / 2) * 2);
const b64of = (text) => { const u = new TextEncoder().encode(text); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
const isMac = /Mac|iPhone|iPad/.test(navigator.platform);

// ---- settings, kept in this browser ----
const store = {
  get(k, fallback) {
    if (theme) return fallback;
    try { return localStorage.getItem("unomarchy." + k) ?? fallback; } catch { return fallback; }
  },
  set(k, value) {
    if (theme) return;
    try { localStorage.setItem("unomarchy." + k, value); } catch {}
  }
};
const keep = q.has("keep") ? q.get("keep") === "1" : store.get("keep", "0") === "1";   // the machine's disk survives a reload
// The screen: "sharp" draws one machine pixel per screen pixel (four times the pixels on a high-density
// screen, with the desktop scaled 2x so everything keeps its size); "fast" draws one per CSS pixel.
const sharp = q.has("sharp") ? q.get("sharp") === "1" : store.get("sharp", "0") === "1";
const fx = q.has("fx") ? q.get("fx") === "1" : store.get("fx", "0") === "1";   // Omarchy's animations, blur and shadows
const textPx = Math.min(20, Math.max(9, +(q.get("text") || store.get("text", "14")) || 14));   // Omarchy's own text size, in px (its default is 12)
const SCALE = sharp && (window.devicePixelRatio || 1) >= 1.5 ? 2 : 1;
let superKey = store.get("super", "alt");                                               // which key is SUPER: "alt" or "meta"

// ---- what the visitor is told ----
const stage = (t, d = "") => { $("stage").textContent = t; $("detail").textContent = d; };
const progress = (f) => { $("bar").firstElementChild.style.width = Math.round(Math.max(0, Math.min(1, f)) * 100) + "%"; };
const toast = (t, ms = 3500) => { const el = $("toast"); el.textContent = t; el.style.display = "block"; clearTimeout(toast.t); toast.t = setTimeout(() => (el.style.display = "none"), ms); };
function fail(title, detail) { if (theme) track("start_failed"); window.bootErr = `${title}: ${detail}`; document.body.classList.remove("ready"); $("loading").classList.add("failed"); stage(title, detail); console.error(title, detail); }
$("retry").onclick = () => location.reload();
function showKeys() {
  const s = superKey === "alt" ? (isMac ? "Option" : "Alt") : isMac ? "Cmd" : "Win", a = superKey === "alt" ? (isMac ? "Cmd" : "Win") : isMac ? "Option" : "Alt";
  for (const el of document.querySelectorAll("kbd.super")) el.textContent = s;
  for (const el of document.querySelectorAll("kbd.alt")) el.textContent = a;
  $("keynote").textContent = `Omarchy's SUPER key is ${s} here, because the browser keeps some ${isMac ? "Cmd" : "Win"} shortcuts for itself. You can change that once the desktop is up.`;
  $("superNote").textContent = superKey === "alt" ? `${s} is SUPER, ${a} is ALT. Works everywhere.` : `${s} is SUPER. The browser keeps ${isMac ? "Cmd+W, Cmd+Q, Cmd+T" : "the Win key"} unless the desktop is fullscreen.`;
  $("superKey").value = superKey;
}
showKeys();

// ---- can this browser run it at all? ----
function unsupported() {
  if (typeof WebAssembly !== "object") return "This browser has no WebAssembly.";
  if (typeof SharedArrayBuffer !== "function" || !self.crossOriginIsolated) return "This page was served without the isolation headers the machine needs (or the browser is too old for them).";
  if (typeof WebAssembly.Suspending !== "function") return "This browser lacks a WebAssembly feature the machine needs (JSPI). A current Chrome, Edge, Firefox or Safari has it; on an iPhone or iPad it needs iOS 27 or later.";
  return null;
}

async function main() {
  const why = unsupported(); if (why) return fail("This browser cannot run it", why);

  // The internet: through a relay the visitor runs on their own computer (/internet.html says how and why), so the machine's
  // traffic leaves from their network and none of it passes through this site. It is used only once they have connected it
  // there, because the browser asks before a page may reach a program on the same computer. ?relay= names one for this visit:
  // 1 (the usual address), a path on this site (local development) or a ws:// address on this computer. ?net=0: never.
  const relayOf = (v) => (!v ? null : v === "1" ? "ws://127.0.0.1:7878/" : /^\/[\w./-]*$/.test(v) || /^ws:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/$/.test(v) ? v : null);
  const relay = q.get("net") === "0" ? null : relayOf(q.get("relay")) || relayOf((() => { try { return localStorage.getItem("unomarchy.relay") || ""; } catch { return ""; } })());
  const W = even(innerWidth) * SCALE, H = even(innerHeight) * SCALE; cv.width = W; cv.height = H;
  const image = /^[\w.-]+\.erofs$/.test(q.get("image") || "") ? q.get("image") : (window.UNOMARCHY_IMAGE || "arch.erofs");

  // The service worker brings the system image in one stream and keeps it in this browser (sw.js).
  // Without it everything still works, only slower from far away. ?sw=0 leaves it out.
  if (q.get("sw") !== "0" && "serviceWorker" in navigator) {
    try { stage("Getting ready…", "");
      const controller = await bootWorker(navigator.serviceWorker);
      controller?.postMessage({ type: "image", image });
      navigator.serviceWorker.addEventListener("message", (e) => { if (e.data?.type === "stats") window.swStats = e.data.stats[image]; });
      window.swOn = !!controller;
    } catch (e) { console.warn("no service worker:", e); }
  } else if (q.get("sw") === "0") { try { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); } catch {} }
  stage("Starting Linux…", "the kernel and its processor, in WebAssembly");
  let vm;
  try {
    vm = await createKernel({
      distro: new URL("/" + image, location.href).href, gl: true, gpu: true, worker: true,
      // The machine hands each copied text to the page (wl-paste --watch clip-page, in guest-start.sh).
      commands: { "clip-page": async (c) => { const parts = []; let n = 0; for await (const ch of c.stdin) { n += ch.length; if (n < 1e6) parts.push(ch); } const text = await new Blob(parts).text(); if (text) window.copiedOut?.(text); return 0; } },
      ...(keep ? { disks: [{ kind: "data", template: "bundled", backend: "opfs" }] } : {}),
      ...(relay ? { net: { kind: "net", backend: { kind: "wisp", servers: new URL(relay, location.href.replace(/^http/, "ws")).href } } } : {}),
      ...(q.has("profile") ? { profile: { insns: +q.get("profile") || 1000000 } } : {}),   // unkernel's guest profiler, for tools/bench.mjs
      display: { width: W, height: H }, memoryMiB: +(q.get("mem") || 2048), cpus: +(q.get("cpus") || Math.min(4, navigator.hardwareConcurrency || 2)),
    });
  } catch (e) { return fail("The machine did not start", String(e?.message || e)); }
  window.vm = vm; window.bootMs = Math.round(performance.now() - t0);
  const dec = new TextDecoder(), str = (x) => (typeof x === "string" ? x : dec.decode(x));
  const sh = window.sh = async (cmd, timeout = 60000) => { const r = await vm.exec("sh", ["-c", cmd], { signal: AbortSignal.timeout(timeout) }); return str(r.stdout) + str(r.stderr); };
  vm.exited?.then(() => { if (!window.leaving) fail("The machine stopped", "Reload the page to start it again."); });

  // ---- the screen ----
  window.frames = 0;
  (function draw() {
    let r = null; try { r = vm.gl?.gpu?.drawFrame(ctx); } catch (e) { window.drawErr = String(e); }
    if (r === null || r === undefined) { const f = vm.frame?.(); if (f) { if (cv.width !== f.width) { cv.width = f.width; cv.height = f.height; } ctx.putImageData(new ImageData(new Uint8ClampedArray(f.data.buffer, f.data.byteOffset, f.data.byteLength), f.width, f.height), 0, 0); window.frames++; } }
    else if (r) window.frames++;
    requestAnimationFrame(draw);
  })();

  // ---- start Omarchy ----
  stage("Starting Omarchy…", "Hyprland, then Omarchy's shell");
  const EXPECT = +(window.UNOMARCHY_START_BYTES || 330e6);   // what a start reads from the image, measured; for the bar only
  const watch = setInterval(() => { try { navigator.serviceWorker?.controller?.postMessage({ type: "stats" }); const sw = window.swStats, b = Number(vm.stats().block.bytesRead);
      if (sw?.chunks && sw.state === "arriving") { progress(sw.arrived / sw.chunks); $("detail").textContent = `downloading the system: ${(sw.arrived / 4).toFixed(0)} of ${(sw.chunks / 4).toFixed(0)} MB`; }
      else if (sw?.state === "stored") { progress(Math.min(1, b / EXPECT)); $("detail").textContent = "the system is on this computer; starting it"; }
      else { progress(b / EXPECT); $("detail").textContent = `${(b / 1048576).toFixed(0)} MB of the system read so far`; } } catch {} }, 400);
  try {
    const response = await fetch("/guest-start.sh");
    if (!response.ok) throw Error("Could not load the desktop startup script.");
    const script = await response.text();
    // Pass the slug as a positional argument, never as shell source.
    const start = await vm.exec("sh", ["-c", `echo ${btoa(unescape(encodeURIComponent(script)))} | base64 -d > /tmp/start.sh; UNOMARCHY_NET=${relay ? 1 : 0} UNOMARCHY_KEEP=${keep ? 1 : 0} UNOMARCHY_SCALE=${SCALE} UNOMARCHY_TEXT=${textPx} UNOMARCHY_FX=${fx ? 1 : 0} bash /tmp/start.sh "$1"`,
      "start", theme?.slug || ""], {signal: AbortSignal.timeout(240000)});
    if (start.exitCode !== 0) throw Error(theme ? "Could not start " + theme.name : "Desktop startup failed");
    await waitFor(async () => (await sh(". ~/.desktop-env; hyprctl -j layers 2>/dev/null | grep -q omarchy-bar && echo present")).trim() === "present", 120000);
    // A mapped layer can still be covered by a black startup screen.
    // Older, user-selected images may lack this Quickshell method.
    if (theme || (await sh(". ~/.desktop-env; grep -q 'function desktopReady(' \"$OMARCHY_PATH/shell/shell.qml\" && echo supported")).trim() === "supported") {
      clearInterval(watch);
      stage(theme ? "Opening " + theme.name + "…" : "Opening Omarchy…", "Waiting for the bar and wallpaper");
      await waitFor(async () => (await sh(". ~/.desktop-env; OMARCHY_SHELL_IPC_TIMEOUT=5s omarchy-shell shell desktopReady")).trim() === "true", 120000);
    }
  } catch (e) {
    clearInterval(watch);
    fail("Omarchy did not start", String(e?.message || e));
    window.leaving = true;
    await vm.stop().catch(() => {});
    return;
  }
  clearInterval(watch); progress(1);
  window.readyMs = Math.round(performance.now() - t0);
  document.body.classList.add("ready"); cv.focus();
  if (theme) {
    const seconds = window.readyMs / 1000;
    track("desktop_ready", { seconds, kept: 0 });
    track("theme_ready", { seconds });
  }
  navigator.serviceWorker?.controller?.postMessage({ type: "more", image });   // the browser's part of the system, in the background
  $("info").textContent = `Ready in ${(window.readyMs / 1000).toFixed(1)} s · ${vm.stats().cpus} processors · ${relay ? "internet on" : "no internet"} · ${keep ? "kept between visits" : "fresh each visit"}`;

  // ---- keyboard ----
  // SUPER: by default Option/Alt, with Cmd/Win as ALT (the two swap), because the browser and the system
  // keep Cmd/Win shortcuts unless the desktop is fullscreen with the keyboard locked.
  const SWAP = { AltLeft: "MetaLeft", AltRight: "MetaRight", MetaLeft: "AltLeft", MetaRight: "AltRight", OSLeft: "AltLeft", OSRight: "AltRight" };
  const linuxKey = (code) => domCodeToLinux(superKey === "alt" && SWAP[code] ? SWAP[code] : code);
  const down = new Set();
  // Held keys: the machine's own key repeat is off (guest-start.sh), because it is busy at times and
  // then sees a release late, which turned one tap into a row of letters. This computer's repeat is
  // passed on instead, as a release and a new press; not while SUPER is held, so a held shortcut runs once.
  const sendKey = (k, press) => vm.evdev.key(k, press);
  const SUPERS = [domCodeToLinux("MetaLeft"), domCodeToLinux("MetaRight")], MODS = new Set(["ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight", "AltLeft", "AltRight", "MetaLeft", "MetaRight", "OSLeft", "OSRight", "CapsLock"]);
  const key = (e, press) => {
    if (document.activeElement !== cv) return;
    const k = linuxKey(e.code); if (!k || !vm.evdev?.keyboardOpen) return;
    e.preventDefault();
    if (press && isPaste(e)) return void pasteThen(() => tapChord(e));   // the visitor's clipboard goes in first
    if (press && e.repeat) { if (!MODS.has(e.code) && down.has(k) && !SUPERS.some((m) => down.has(m))) { sendKey(k, false); sendKey(k, true); } return; }
    press ? down.add(k) : down.delete(k); sendKey(k, press);
  };
  cv.addEventListener("keydown", (e) => key(e, true)); cv.addEventListener("keyup", (e) => key(e, false));
  const releaseAll = () => { down.clear(); vm.evdev.releaseAll(); };
  cv.addEventListener("blur", releaseAll); addEventListener("blur", releaseAll);

  // ---- clipboard ----
  // In: on a paste chord (SUPER+V, Ctrl+V, Ctrl+Shift+V) this computer's clipboard text becomes the
  // machine's clipboard before the keys are sent on. Out: the machine reports each copy to the page.
  const isPaste = (e) => e.code === "KeyV" && !e.repeat && ((superKey === "alt" ? e.altKey : e.metaKey) || e.ctrlKey);
  let lastIn = "";
  async function pasteThen(send) {
    try { const text = await navigator.clipboard.readText();
      if (text && text !== lastIn && text.length < 1e6) { lastIn = text; const b64 = b64of(text);
        await sh("rm -f /tmp/.clip-in"); for (let i = 0; i < b64.length; i += 60000) await sh(`printf %s '${b64.slice(i, i + 60000)}' >> /tmp/.clip-in`);
        await sh(". ~/.desktop-env; base64 -d /tmp/.clip-in | wl-copy; rm -f /tmp/.clip-in", 8000); } }
    catch { toast("The browser did not allow reading the clipboard: the machine's own clipboard was pasted."); }
    send();
  }
  const tapChord = (e) => { const mods = [[e.ctrlKey, "ControlLeft"], [e.shiftKey, "ShiftLeft"], [e.altKey, "AltLeft"], [e.metaKey, "MetaLeft"]].filter(([on]) => on).map(([, c]) => linuxKey(c)), k = linuxKey(e.code);
    for (const m of mods) if (!down.has(m)) sendKey(m, true);
    sendKey(k, true); sendKey(k, false); for (const m of mods) if (!down.has(m)) sendKey(m, false); };
  window.copiedOut = async (text) => { if (text === lastIn) return; lastIn = text; try { await navigator.clipboard.writeText(text); } catch { window.pendingCopy = text; } };
  cv.addEventListener("pointerdown", () => { if (window.pendingCopy) { navigator.clipboard.writeText(window.pendingCopy).catch(() => {}); window.pendingCopy = null; } });

  // ---- pointer ----
  const BTN = [272, 274, 273];
  const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  // The pointer on screen is this computer's own (the machine's is hidden, guest-start.sh): it moves at
  // once, where the machine's would trail by the time the machine takes to draw a frame. The machine is
  // told where it is once per frame, not once per mouse event: each one costs it work.
  let moveTo = null, moveBy = [0, 0], moveQueued = false;
  const flushMove = () => { moveQueued = false; if (moveTo && vm.evdev.tabletOpen) vm.evdev.moveTo(...moveTo); else if (moveBy[0] || moveBy[1]) vm.evdev.move(moveBy[0], moveBy[1]); moveTo = null; moveBy = [0, 0]; };
  cv.addEventListener("pointermove", (e) => { moveTo = pos(e); moveBy[0] += e.movementX; moveBy[1] += e.movementY; if (!moveQueued) { moveQueued = true; requestAnimationFrame(flushMove); } });
  const button = (e, press) => { cv.focus(); if (press) cv.setPointerCapture?.(e.pointerId); moveTo = null; moveBy = [0, 0]; if (vm.evdev.tabletOpen) vm.evdev.moveTo(...pos(e)); const c = BTN[e.button]; if (c) (vm.evdev.tabletOpen ? vm.evdev.tabletButton(c, press) : vm.evdev.button(c, press)); e.preventDefault(); };
  cv.addEventListener("pointerdown", (e) => button(e, true)); cv.addEventListener("pointerup", (e) => button(e, false));
  cv.addEventListener("contextmenu", (e) => e.preventDefault());
  let wheelAcc = 0;
  cv.addEventListener("wheel", (e) => { e.preventDefault(); wheelAcc += e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY; while (Math.abs(wheelAcc) >= 40) { const up = wheelAcc < 0; (vm.evdev.tabletOpen ? vm.evdev.tabletWheel : vm.evdev.wheel).call(vm.evdev, up ? 1 : -1); wheelAcc += up ? 40 : -40; } }, { passive: false });

  // ---- size: the machine's monitor is the window, pixel for pixel ----
  const setSize = (w, h) => { w = even(w) * SCALE; h = even(h) * SCALE; if (cv.width === w && cv.height === h) return; cv.width = w; cv.height = h; vm.updateDisplaySize({ width: w, height: h });
    setTimeout(() => sh(`. ~/.desktop-env 2>/dev/null && hyprctl eval 'hl.monitor({ output = "", mode = "${w}x${h}", position = "auto", scale = ${SCALE} })'`).catch(() => {}), 300); };   // Hyprland keeps its mode on a hotplug, so it is told
  let sizeTimer = 0; const fit = () => { clearTimeout(sizeTimer); sizeTimer = setTimeout(() => setSize(innerWidth, innerHeight), 250); };
  addEventListener("resize", fit); window.fit = fit;

  // ---- the page's own controls ----
  $("hudBtn").onclick = () => $("hud").classList.toggle("open");
  cv.addEventListener("pointerdown", () => $("hud").classList.remove("open"));
  $("fs").onclick = async () => { $("hud").classList.remove("open");
    if (document.fullscreenElement) return document.exitFullscreen();
    try { await document.documentElement.requestFullscreen({ navigationUI: "hide" }); await navigator.keyboard?.lock?.(); } catch (e) { toast(`No fullscreen here: ${e.message}`); } cv.focus(); };
  document.addEventListener("fullscreenchange", () => { $("fs").textContent = document.fullscreenElement ? "Leave" : "Enter"; if (!document.fullscreenElement) navigator.keyboard?.unlock?.(); fit(); cv.focus(); });
  if (theme) {
    $("info").textContent = theme.name + " · Temporary desktop · " + $("info").textContent;
    return;
  }
  $("superKey").onchange = () => { superKey = $("superKey").value; store.set("super", superKey); releaseAll(); showKeys(); cv.focus(); };
  $("sharp").textContent = sharp ? "Sharp" : "Fast";
  $("sharpNote").textContent = (window.devicePixelRatio || 1) < 1.5 ? "This screen has one pixel per point, so both settings look the same." : sharp ? `Drawn at this screen's full resolution (${cv.width} x ${cv.height}). Four times the pixels to draw, so the desktop responds slower. Fast is the default.` : `Drawn at half this screen's resolution (${cv.width} x ${cv.height}): the fast setting. Sharp uses every pixel and responds slower.`;
  $("text").value = String(textPx); $("text").onchange = () => { store.set("text", $("text").value); window.leaving = true; location.reload(); };
  $("fx").textContent = fx ? "On" : "Off"; $("fx").onclick = () => { store.set("fx", fx ? "0" : "1"); window.leaving = true; location.reload(); };
  $("sharp").onclick = () => { store.set("sharp", sharp ? "0" : "1"); window.leaving = true; location.reload(); };
  $("keep").textContent = keep ? "On" : "Off";
  $("keepNote").textContent = keep ? "Files, settings and any keys you typed inside are stored in this browser, and nowhere else. Turning this off reloads and starts fresh (the stored machine stays until you wipe it)." : "Each visit starts from a clean machine. Turn this on to keep your files and settings in this browser; it reloads the page.";
  $("keep").onclick = () => { store.set("keep", keep ? "0" : "1"); window.leaving = true; location.reload(); };
  $("wipe").onclick = async () => { if (!confirm("Delete the stored machine in this browser and start again from a clean one?")) return; window.leaving = true;
    try { const root = await navigator.storage.getDirectory(); for await (const [name] of root.entries()) await root.removeEntry(name, { recursive: true }); } catch {}
    location.reload(); };
}

async function waitFor(test, ms) { const end = performance.now() + ms; for (;;) { if (await test().catch(() => false)) return; if (performance.now() > end) throw new Error("timed out waiting for the desktop to draw"); await new Promise((r) => setTimeout(r, 700)); } }

main().catch((e) => fail("Something went wrong", String(e?.stack || e)));
