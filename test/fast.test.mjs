// The page-drawn shell (fast.html) end to end, in a headless browser: start, a terminal and typing,
// Omarchy's menu (rows, search, navigation), the app grid, a prompt asked by a script, the keybindings
// list, a theme change, window keys, and what the machine is told when it asks hyprctl.
// Run: node test/fast.test.mjs   (IMG=other.erofs picks an image)
import { launchBrowser } from "./browser.mjs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url)), PORT = process.env.PORT || "8796", IMG = process.env.IMG || "arch.erofs";
const srv = spawn(process.execPath, [ROOT + "serve.mjs"], { env: { ...process.env, PORT}, stdio: ["ignore", "ignore", "inherit"] });
await new Promise((r) => setTimeout(r, 1200));
const browser = await launchBrowser().catch(error => { srv.kill(); throw error; });
let failed = 0; const check = (name, ok, detail = "") => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? "  (" + detail + ")" : ""}`); };
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage(); const errors = []; page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
const sleep = (ms) => page.waitForTimeout(ms), sh = (c, ms = 120000) => page.evaluate(([c, ms]) => window.sh(c, ms), [c, ms]).then((x) => x.trim());
const wait = (fn, arg, ms = 60000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
const rows = () => page.evaluate(() => window.menu.state.rows.map((r) => r.label));
const pick = async (label) => { const i = (await rows()).indexOf(label); if (i < 0) return false; await page.evaluate((i) => { const S = window.menu.state; S.sel = i; S.cursorActive = true; }, i); await page.keyboard.press("Enter"); await sleep(250); return true; };
const windows = () => page.evaluate(() => window.tiler.windows().length);
try {
  // Exercise the new tab without contacting the example site, and keep
  // both the desktop's clipboard and network requests inside this profile.
  const context = page.context();
  await context.route(url => /^https?:$/.test(url.protocol) &&
    (url.origin !== "http://localhost:" + PORT || url.pathname === "/geo"),
    route => route.request().url() === "https://example.com/" ?
      route.fulfill({ contentType: "text/html", body: "<title>Link destination</title>" }) :
      route.abort("blockedbyclient"));
  await context.addInitScript(() => {
    let value = "";
    Object.defineProperty(navigator, "clipboard", { value: {
      writeText: async text => { value = text; }, readText: async () => value, write: async () => {}
    } });
  });
  let t = Date.now(); await page.goto(`http://localhost:${PORT}/fast.html?image=${IMG}&net=0&sw=0&idle=0`);
  await wait(() => window.bootErr || window.readyMs, null, 180000); const err = await page.evaluate(() => window.bootErr || "");
  check("starts", !err, err || `ready ${(await page.evaluate(() => window.readyMs / 1000)).toFixed(1)} s after the page opened`); if (err) throw new Error("no start");
  check("no compositor and no Omarchy shell run in the machine", (await sh("pgrep -c 'Hyprland|quickshell' || true")) === "0");

  t = Date.now(); await page.keyboard.press("Alt+Enter"); check("SUPER+RETURN opens a terminal", await wait(() => window.tiler.windows().length === 1), `${Date.now() - t} ms`);
  await sleep(2500); await page.keyboard.type("touch /tmp/typed-ok"); await page.keyboard.press("Enter"); await sleep(1200);   // no shifted characters: the test driver sends those without Shift
  check("typing reaches the terminal", (await sh("ls /tmp/typed-ok")) === "/tmp/typed-ok");
  check("the machine sees the window through hyprctl", /"class": "foot"/.test(await sh("hyprctl clients -j")) && (await sh("hyprctl activewindow -j | jq -r .class")) === "foot");

  t = Date.now(); await page.keyboard.press("Alt+Space"); const opened = await wait(() => window.menu.opened, null, 5000), ms = Date.now() - t;
  check("SUPER+SPACE opens Omarchy's menu", opened && (await rows()).join(",") === "Apps,Appearance,Trigger,Setup,Install,Remove,Update,Learn,System", `${ms} ms; ${(await rows()).join(", ")}`);
  await wait(() => window.menu.state.guardRuns >= 1, null, 120000);
  const timing = await page.evaluate(async () => { const out = []; for (const ch of ["s", "e", "t"]) { const t = performance.now(); dispatchEvent(new KeyboardEvent("keydown", { key: ch, code: "Key" + ch.toUpperCase(), bubbles: true })); await new Promise((r) => setTimeout(r, 0)); await new Promise((r) => requestAnimationFrame(r)); out.push(Math.round(performance.now() - t)); } return out; });
  const found = await page.evaluate(() => window.menu.state.rows.slice(0, 4).map((r) => r.label + (r.detail ? " [" + r.detail + "]" : "")));
  check("a search lists what Omarchy's own code ranks first", found[0] === "Setup" && found[1] === "Set one [Trigger › Reminder]", `${found.join(" | ")}; per key ${timing.join(", ")} ms`);
  await page.keyboard.press("Escape"); await sleep(150); await pick("Appearance"); check("a submenu opens and Backspace goes back", (await rows()).includes("Theme") && (await page.keyboard.press("Backspace"), await sleep(150), (await rows())[0] === "Apps"));
  await page.keyboard.press("Escape"); check("Escape closes it", !(await page.evaluate(() => window.menu.opened)));

  await wait(() => window.mark.icons, null, 120000);
  t = Date.now(); await page.keyboard.press("Alt+Meta+Space"); const grid = await wait(() => window.grid.opened && window.grid.state.apps.length > 0, null, 5000);
  const apps = await page.evaluate(() => window.grid.state.apps.map((a) => a.name));
  check("SUPER+ALT+SPACE opens the app grid", grid && apps.includes("Chromium") && !apps.includes("Foot Server"), `${Date.now() - t} ms; ${apps.length} apps`);
  await page.keyboard.type("chro"); await sleep(150); check("the grid's search ranks by Omarchy's own code", (await page.evaluate(() => window.grid.state.apps[0]?.name)) === "Chromium");
  await page.keyboard.press("Escape"); await page.keyboard.press("Escape");

  await page.evaluate(() => window.detach("omarchy-menu-select 'Pick one' alpha beta gamma > /tmp/sel.out 2>&1")); await wait(() => window.menu.opened && window.menu.state.mode === "select", null, 20000);
  await page.keyboard.press("ArrowDown"); await page.keyboard.press("Enter"); await sleep(1500); check("a script's own prompt (omarchy-menu-select) is asked and answered", (await sh("cat /tmp/sel.out")) === "beta");

  await page.keyboard.press("Alt+k"); await wait(() => window.menu.state.mode === "keybindings" && window.menu.state.rows.length > 50, null, 30000);
  const kb = await page.evaluate(() => window.menu.state.rows.length); check("SUPER+K lists the keybindings from Omarchy's own script", kb > 100, `${kb} rows`); await page.keyboard.press("Escape");

  const before = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--background"));
  const dockIcons = () => [...document.querySelectorAll("#dock img")].map((i) => i.src.length + ":" + i.src.slice(-60)).join("|"), iconsBefore = await page.evaluate(dockIcons);
  await page.keyboard.press("Alt+Space"); await sleep(150); await pick("Appearance"); await pick("Theme"); const picker = await wait(() => window.picker.opened && window.picker.state.rows.length > 5, null, 60000);
  await page.keyboard.type("gruvbox"); await sleep(300); t = Date.now(); await page.keyboard.press("Enter");
  const themed = await wait((b) => getComputedStyle(document.documentElement).getPropertyValue("--background") !== b, before, 120000);
  check("Appearance > Theme changes the theme with omarchy-theme-set", picker && themed && (await sh("cat ~/.local/state/omarchy/current/theme.name")) === "gruvbox", `page recoloured after ${Date.now() - t} ms`);
  check("the dock's icons follow the theme", !!iconsBefore && await wait((b) => { const n = [...document.querySelectorAll("#dock img")].map((i) => i.src.length + ":" + i.src.slice(-60)).join("|"); return n && n !== b; }, iconsBefore, 30000).then(() => true, () => false), iconsBefore.slice(0, 40));

  await sleep(3000); await page.keyboard.press("Alt+Enter"); await wait(() => window.tiler.windows().length === 2); await page.keyboard.press("Alt+Digit2"); await sleep(200);
  check("SUPER+2 goes to workspace 2", (await page.evaluate(() => window.tiler.workspace())) === 2 && (await sh("hyprctl activeworkspace -j | jq .id")) === "2"); await page.keyboard.press("Alt+Digit1"); await sleep(200);
  await sh("hyprctl dispatch 'hl.dsp.focus({ workspace = 3 })'"); check("a script moves the desktop with hyprctl dispatch", (await page.evaluate(() => window.tiler.workspace())) === 3); await sh("hyprctl dispatch workspace 1");
  // Sizes: the numbers are Hyprland's own in this image (measured with hyprctl clients, 1440x900).
  const geo = () => page.evaluate(() => window.tiler.windows().filter((w) => w.ws === 1).map((w) => { const r = window.tiler.frame(w.key).getBoundingClientRect(); return [r.x + 2, r.y + 2, r.width - 4, r.height - 4].join(","); }).sort().join(" | "));
  await sleep(600); check("two windows tile where Hyprland puts them", (await geo()) === "12,42,701,846 | 727,42,701,846", await geo());
  await page.keyboard.press("Alt+Equal"); await sleep(500); const g1 = await geo(); await page.keyboard.press("Alt+ArrowLeft"); await sleep(200); await page.keyboard.press("Alt+Minus"); await page.keyboard.press("Alt+Minus"); await sleep(500);
  check("SUPER+= and SUPER+- move the split by 100 px, whichever window has the focus", g1 === "12,42,801,846 | 827,42,601,846" && (await geo()) === "12,42,601,846 | 627,42,801,846", `${g1} then ${await geo()}`);
  await page.mouse.move(620, 300); await sleep(150); const cur = await page.evaluate(() => document.getElementById("desktop").style.cursor); await page.mouse.down(); await page.mouse.move(720, 300, { steps: 8 }); await page.mouse.up(); await sleep(500);
  check("the border between two windows drags", cur === "ew-resize" && (await geo()) === "12,42,701,846 | 727,42,701,846", `${cur}; ${await geo()}`);
  await page.keyboard.down("Alt"); await page.mouse.move(900, 400); await page.mouse.down({ button: "right" }); await page.mouse.move(840, 400, { steps: 6 }); await page.mouse.up({ button: "right" }); await page.keyboard.up("Alt"); await sleep(500);
  check("SUPER + right button resizes from inside a window", (await geo()) === "12,42,641,846 | 667,42,761,846", await geo());
  await sh("omarchy-toggle-animations off"); await sleep(900); const off = await page.evaluate(() => document.body.classList.contains("noanim")); await sh("omarchy-toggle-animations on"); await sleep(900);
  check("Omarchy's animation toggle turns the page's animations off and on", off && !(await page.evaluate(() => document.body.classList.contains("noanim"))) && (await sh("omarchy-hyprland-animations-off && echo off || echo on")) === "on");
  await page.keyboard.press("Alt+w"); check("SUPER+W closes a window", await wait(() => window.tiler.windows().length === 1, null, 15000));
  await page.keyboard.press("Control+Alt+b"); await wait(() => window.bt.opened && /BlueZ|No devices|cannot share|no Bluetooth|did not start|Enter connects/.test(window.bt.state.status), null, 60000); const bts = await page.evaluate(() => window.bt.state.status); await page.keyboard.press("Escape");
  check("SUPER+CTRL+B opens the Bluetooth panel, which says what it can do here", /BlueZ, Linux|No devices yet|Enter connects|cannot share Bluetooth|no Bluetooth adapter/.test(bts), bts.slice(0, 90));
  await page.keyboard.press("Control+Alt+e"); await wait(() => window.list.opened && window.list.state.shown.length > 10, null, 30000); await page.keyboard.type("rocket"); await sleep(200);
  const em = await page.evaluate(() => window.list.state.shown[0]?.e); await page.keyboard.press("Enter"); await sleep(600);
  check("SUPER+CTRL+E finds an emoji with Omarchy's own list and search", em === "\u{1f680}" && (await page.evaluate(() => window.clips[0])) === "\u{1f680}", em);
  await page.keyboard.press("Control+Alt+v"); await sleep(300); check("SUPER+CTRL+V lists what was copied", (await page.evaluate(() => window.list.opened && window.list.state.shown[0]?.value)) === "\u{1f680}"); await page.keyboard.press("Escape");
  await sh("gdbus call --session --dest org.freedesktop.Notifications --object-path /org/freedesktop/Notifications --method org.freedesktop.Notifications.Notify app 0 '' 'From a program' 'over D-Bus' '[]' '{}' 5000"); await sleep(800);
  check("a program's notification (D-Bus) is shown by the page", /From a program/.test(await page.evaluate(() => document.getElementById("notes").textContent)));
  await sh("omarchy-shell notifications dismissAll; omarchy-shell notifications toggleDnd"); await sh("gdbus call --session --dest org.freedesktop.Notifications --object-path /org/freedesktop/Notifications --method org.freedesktop.Notifications.Notify app 0 '' 'While silenced' '' '[]' '{}' 5000"); await sleep(700);
  const quiet = await page.evaluate(() => document.getElementById("notes").textContent), told = await sh("omarchy-shell notifications isDnd"); await sh("omarchy-shell notifications showHistory"); await sleep(300);
  check("do not disturb keeps a notification out of sight and in the history", !/While silenced/.test(quiet) && told === "true" && /While silenced/.test(await page.evaluate(() => document.getElementById("notes").textContent))); await sh("omarchy-shell notifications dismissAll; omarchy-shell notifications toggleDnd");
  await page.click("#clock"); await sleep(300); check("the clock opens Omarchy's calendar on today", (await page.evaluate(() => window.pops.id === "omarchy.clock" && +document.querySelector("#pop .today")?.textContent)) === new Date().getDate()); await page.keyboard.press("Escape");
  for (const [keys, id, want] of [["Control+Alt+a", "omarchy.audio", /Audio/], ["Control+Alt+n", "omarchy.network", /connect|DNS/], ["Control+Alt+d", "omarchy.monitor", /1x|2x/], ["Control+Alt+x", "omarchy.agents", /Claude/], ["Control+Alt+Meta+e", "omarchy.elsewhen", /Tokyo/]]) {
    await page.keyboard.press(keys); const ok = await wait(([id, src]) => window.pops.id === id && new RegExp(src, "i").test(document.getElementById("pop").textContent), [id, want.source], 10000), text = await page.evaluate(() => document.getElementById("pop").textContent); check(`${keys.replace("Control", "CTRL").replace("Alt", "SUPER").replace("Meta", "ALT")} opens ${id.split(".")[1]} under the bar`, ok && want.test(text), text.replace(/\s+/g, " ").slice(0, 70)); await page.keyboard.press("Escape"); await sleep(200); }
  // Omarchy's quick toggles: unseen beside the clock until the pointer is there, each doing its job.
  const marks = () => page.evaluate(() => ["off", "lit"].map((k) => [...document.querySelectorAll(`#indc .${k} button`)].map((b) => b.textContent.codePointAt(0).toString(16)).join(" ")).join(" / "));
  const mark = async (hex) => { const at = (sel, hex) => page.evaluate(([sel, hex]) => { const b = [...document.querySelectorAll(sel)].find((b) => !hex || b.textContent.codePointAt(0).toString(16) === hex); const r = b.getBoundingClientRect(); return (r.left + r.right) / 2; }, [sel, hex]);
    await page.mouse.move(await at("#indc .lit button"), 15); await sleep(300); const x = await at("#indc button", hex); await page.mouse.move(x, 15); await sleep(200); await page.mouse.click(x, 15); await sleep(700); await page.mouse.move(700, 400); await sleep(500); };
  const hidden = await page.evaluate(() => getComputedStyle(document.querySelector("#indc .off")).opacity); await page.mouse.move(await page.evaluate(() => { const r = document.querySelector("#indc .lit button").getBoundingClientRect(); return (r.left + r.right) / 2; }), 15); await sleep(400);
  check("the quick toggles wait unseen by the clock and show under the pointer", hidden === "0" && (await page.evaluate(() => getComputedStyle(document.querySelector("#indc .off")).opacity)) === "1" && (await marks()) === "f0ec2 f088c f050e f009b ef59 / f07f5", await marks()); await page.mouse.move(700, 400); await sleep(500);
  await mark("f050e"); const night = await page.evaluate(() => getComputedStyle(document.getElementById("night")).display); await mark("f050e");
  check("Night Light warms the screen and Day Light takes it back", night === "block" && (await page.evaluate(() => getComputedStyle(document.getElementById("night")).display)) === "none");
  await mark("f009b"); const silenced = await sh("omarchy-shell notifications isDnd"); await mark("f009b"); check("Silence Notifications is the same switch as Omarchy's do not disturb", silenced === "true" && (await sh("omarchy-shell notifications isDnd")) === "false");
  await mark("f088c"); await sleep(600); const prompt1 = await page.evaluate(() => document.querySelector("#list.ask .ph")?.textContent); await page.keyboard.type("3"); await page.keyboard.press("Enter"); await sleep(300); await page.keyboard.type("tea"); await page.keyboard.press("Enter");
  const setOk = await wait(() => [...document.querySelectorAll("#indc .lit button")].some((b) => b.textContent.codePointAt(0) === 0xf088c), null, 15000), count = await sh("omarchy-reminder show --json | jq .count");
  check("Reminder asks as Omarchy does and omarchy-reminder keeps it", prompt1 === "Remind in minutes..." && setOk && count === "1", `${prompt1}; count ${count}`); await sh("omarchy-reminder clear; omarchy-shell notifications dismissAll");
  await page.mouse.move(700, 500); await page.mouse.move(720, 899); await sleep(500); const dk = await page.evaluate(() => [...document.querySelectorAll("#dock.open button")].map((b) => (b.dataset.name || "") + (b.classList.contains("run") ? "*" : "")).join(", "));
  check("the dock comes up at the bottom edge with Omarchy's pinned apps, the running one marked", /Browser/.test(dk) && /Terminal\*/.test(dk), dk); await page.mouse.move(700, 400); await sleep(500);
  // Omarchy starts the browser through the user session's systemd-run, which this page stands in for.
  t = Date.now(); await page.keyboard.press("Alt+Shift+b"); const browser = await wait(() => window.tiler.windows().some((w) => /chrom/i.test(w.appId)), null, 120000);
  check("SUPER+SHIFT+B opens the browser with Omarchy's own launcher", browser, `${Math.round((Date.now() - t) / 1000)} s`); await sh("pkill -f /usr/lib/chromium || true"); await wait(() => !window.tiler.windows().some((w) => /chrom/i.test(w.appId)), null, 20000);
  // Sound: PipeWire drives unkernel's card, and what a program plays reaches the page's audio output.
  const soundUp = await page.evaluate(() => window.soundUp); await sh("python3 -c \"import wave,math,struct; w=wave.open('/tmp/tone.wav','wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(48000); w.writeframes(b''.join(struct.pack('<hh',*(int(9000*math.sin(i/17)),)*2) for i in range(48000*5))); w.close()\"; setsid -f pw-play /tmp/tone.wav >/dev/null 2>&1 </dev/null");
  const heard = await wait(() => window.audio9.playing, null, 15000), sink = await sh("pactl info 2>/dev/null | grep -i 'default sink'"), glyph = await page.evaluate(() => document.querySelector("#ind").textContent.includes("\u{f075f}"));
  check("sound: a tone played in the machine reaches the page, and the bar's speaker is no longer crossed out", soundUp && heard && /speakers/.test(sink) && !glyph, `up ${soundUp}; heard ${heard}; ${sink}; crossed ${glyph}`); await sh("pkill pw-play || true");
  // GPU: Chromium's window arrives as GPU images from unkernel's renderer, not as copied pixels.
  await sh("printf '<body style=background:#124><div id=b style=width:99px;height:99px;background:#f0f></div><script>let a=0;(function f(){b.style.transform=`rotate(${a++}deg)`;requestAnimationFrame(f)})()</script>' > /tmp/gpu.html; setsid -f chromium file:///tmp/gpu.html >/dev/null 2>&1 </dev/null");
  const gpuWin = await wait(() => window.tiler.windows().some((w) => /chrom/i.test(w.appId)), null, 120000), gpuA = await page.evaluate(() => window.gpuStat.images); await sleep(3000); const gpuB = await page.evaluate(() => window.gpuStat.images), glState = await page.evaluate(() => window.vm.gl?.status?.state);
  check("GPU: Chromium draws through the page's WebGL and its frames arrive as images", gpuWin && glState === "ready" && gpuB - gpuA > 30, `renderer ${glState}; ${gpuB - gpuA} frames in 3 s`); await sh("pkill -f /usr/lib/chromium || true"); await wait(() => !window.tiler.windows().some((w) => /chrom/i.test(w.appId)), null, 20000);
  // Video: libva (from the add-on) loads unkernel's driver, which decodes with the browser's WebCodecs.
  const vaVendor = await sh(`python3 - <<'PY'
import ctypes, os
va, drm = ctypes.CDLL("libva.so.2"), ctypes.CDLL("libva-drm.so.2")
drm.vaGetDisplayDRM.restype = ctypes.c_void_p; va.vaQueryVendorString.restype = ctypes.c_char_p
d = ctypes.c_void_p(drm.vaGetDisplayDRM(os.open("/dev/dri/renderD128", os.O_RDWR))); a, b = ctypes.c_int(), ctypes.c_int()
print(va.vaInitialize(d, ctypes.byref(a), ctypes.byref(b)), va.vaQueryVendorString(d).decode())
PY`), vaState = await page.evaluate(() => window.vm.va?.status?.state + " " + (window.vm.va?.status?.profiles || []).join(","));
  check("video: libva finds unkernel's driver, and the browser offers VP9 and H.264 decoding", /^0 kwva/.test(vaVendor) && /^ready .*vp9\.0.*h264/.test(vaState), `${vaVendor}; ${vaState}`);
  // The tray: an icon waits behind the chevron, "Tray icons" pins it to the bar or hides it.
  await sh("setsid -f unomarchy-tray-test 'Tray test' chromium 60 >/tmp/tray-test.log 2>&1 </dev/null"); const inTray = await wait(() => document.querySelectorAll("#tray .drawer button").length === 1, null, 15000);
  await page.click("#tray .chev"); await wait(() => window.pops.id === "omarchy.tray" && document.querySelector("#pop .ty-row"), null, 8000); const row = await page.evaluate(() => document.querySelector("#pop .ty-row").textContent);
  await page.click("#pop .ty-row button:last-child"); await sleep(400); const pinned = await page.evaluate(() => document.querySelectorAll("#tray .pins button").length + "/" + document.querySelectorAll("#tray .drawer button").length); await page.keyboard.press("Escape"); await page.mouse.move(700, 400); await sleep(400);
  await page.click("#tray .pins button"); await sleep(700); const clicked = await sh("grep -c clicked /tmp/tray-test.log");
  check("a tray icon waits behind the chevron, pins to the bar, and a click reaches its app", inTray && /Tray test.*Hide.*Pin/.test(row) && pinned === "1/0" && clicked === "1", `${row}; pinned/drawer ${pinned}; clicked ${clicked}`);
  // A right click shows the item's own menu (dbusmenu), with its tick, separator and greyed row; a row's click goes back to the app.
  await page.click("#tray .pins button", { button: "right" }); await wait(() => document.querySelectorAll("#traymenu button").length > 0, null, 10000);
  const trayRows = await page.evaluate(() => [...document.querySelectorAll("#traymenu > *")].map((e) => e.tagName === "HR" ? "---" : (e.querySelector(".tk").textContent ? "v " : "") + e.textContent.replace(/^[^\w]+/, "") + (e.disabled ? " (off)" : "")).join("|"));
  await page.evaluate(() => [...document.querySelectorAll("#traymenu button")].find((b) => /Quit/.test(b.textContent)).click()); const rowSent = await sh("for i in $(seq 40); do grep -q 'menu row 5 clicked' /tmp/tray-test.log && break; sleep 0.25; done; grep -c 'menu row 5 clicked' /tmp/tray-test.log || true", 30000);
  check("a right click on a tray icon shows the app's own menu and a row reaches the app", trayRows === "Open|v Mute|---|Off today (off)|Quit" && rowSent === "1" && (await page.evaluate(() => document.getElementById("traymenu").style.display === "none")), `${trayRows}; sent ${rowSent}`);
  await page.evaluate(() => window.tray9.toggle("pin", "tray-test")); await sh("pkill -f unomarchy-tray-test || true");
  // Capture, night light, clock format and timezone: Omarchy's own commands, answered by the page.
  await sh("omarchy-capture-screenshot"); await sleep(3500); const pic = await sh("file ~/Pictures/screenshot-*.png | head -1");
  check("a screenshot lands in ~/Pictures", /PNG image data, \d+ x \d+/.test(pic), pic.slice(0, 160));
  await sh("omarchy-toggle-nightlight >/dev/null 2>&1 </dev/null"); await sleep(600); const nt1 = await page.evaluate(() => getComputedStyle(document.getElementById("night")).display), ns1 = await sh("omarchy-toggle-nightlight --status");
  await sh("omarchy-toggle-nightlight >/dev/null 2>&1 </dev/null"); await sleep(600); const nt2 = await page.evaluate(() => getComputedStyle(document.getElementById("night")).display);
  check("the night light toggles from Omarchy's command", nt1 === "block" && /"enabled":true/.test(ns1) && nt2 === "none", nt1 + " " + ns1 + " " + nt2);
  await sh('omarchy-bar set omarchy.clock format "yyyy-MM-dd HH:mm"'); await sleep(800); const ck1 = await page.evaluate(() => document.getElementById("clock").textContent); await sh('omarchy-bar set omarchy.clock format "dddd HH:mm"'); await sleep(500);
  check("the clock takes a format from the menu's command", /^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(ck1), ck1);
  const z0 = await sh("timedatectl show -p Timezone --value"), browserZone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  await sh("sudo timedatectl set-timezone Asia/Kolkata && omarchy-shell -q omarchy.clock refresh"); await sleep(1500);
  const ck2 = await page.evaluate(() => { const want = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" })); return document.getElementById("clock").textContent.endsWith(String(want.getHours()).padStart(2, "0") + ":" + String(want.getMinutes()).padStart(2, "0")); });
  const zg = await sh("date +%Z"); await sh(`sudo timedatectl set-timezone ${z0} && omarchy-shell -q omarchy.clock refresh`); await sleep(800);
  check("the machine starts in the browser's zone, and a chosen zone moves the clock", z0 === browserZone && ck2 && zg === "IST", z0 + " " + browserZone + " " + ck2 + " " + zg);
  check("the recorder's status is answered", (await sh("omarchy-capture-screenrecording --status; echo rc=$?")) === "rc=1");
  // A GPU-drawn browser that shrinks keeps its wide buffer and shows part of it (wp_viewport's source, which the link does not carry):
  // alone on a workspace, then a terminal beside it. The page lays the canvas out at the buffer's size and clips it to the tile.
  { const home = await page.evaluate(() => window.tiler.workspace()); await page.evaluate(() => window.tiler.go(4)); await sleep(500);
    await sh("setsid -f omarchy-launch-browser >/dev/null 2>&1 </dev/null"); await wait(() => window.tiler.windows().some((w) => /chrom/i.test(w.appId)), 60000); await sleep(14000);
    await page.keyboard.press("Alt+Enter"); await sleep(9000);
    const cvs = await page.evaluate(() => [...document.querySelectorAll("#desktop canvas")].filter((c) => c.getBoundingClientRect().width > 300 && getComputedStyle(c).visibility !== "hidden" && c.offsetParent).map((c) => { const r = c.getBoundingClientRect(), k = devicePixelRatio || 1, clip = /inset\(0px ([\d.]+)px ([\d.]+)px/.exec(c.style.clipPath || ""); return { shownW: Math.round(r.width - (clip ? +clip[1] : 0)), bufW: Math.round(c.width / k), cssW: Math.round(r.width), cropped: !!clip }; }));
    const half = await page.evaluate(() => innerWidth / 2);
    check("a browser that shrinks is cropped to its tile, not squeezed into it", cvs.some((c) => c.cropped) && cvs.every((c) => Math.abs(c.cssW - c.bufW) <= 2 && c.shownW < half), JSON.stringify(cvs));
    await sh("pkill -x chromium; pkill -n -x foot; true"); await sleep(2500); await page.evaluate((w) => window.tiler.go(w), home); await sleep(500); }
  // The bar on another edge and the dock on a side (omarchy-bar position, omarchy-dock position).
  const edge = () => page.evaluate(() => { const r = (id) => { const b = document.getElementById(id).getBoundingClientRect(); return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }; }; return { bar: r("bar"), desk: r("desktop"), dock: r("dock"), clock: document.getElementById("clock").textContent }; });
  await sh("omarchy-bar position bottom"); await sleep(1500); const eB = await edge(); await sh("omarchy-bar position left"); await sleep(1500); const eL = await edge();
  await page.evaluate(() => document.getElementById("clock").click()); await sleep(1200); const popL = await page.evaluate(() => Math.round(document.getElementById("pop").getBoundingClientRect().left)); await page.keyboard.press("Escape");
  await sh("omarchy-bar position top; omarchy-dock position left; omarchy-dock visibility always"); await sleep(2000); const eD = await edge(); await sh("omarchy-dock position bottom; omarchy-dock visibility first-app"); await sleep(1500); const eT = await edge();
  check("the bar moves to the bottom and to a side, with the windows and panels beside it", eB.bar.y > 800 && eB.desk.y === 0 && eL.bar.w < 60 && eL.bar.h > 800 && eL.desk.x === eL.bar.w && /\n/.test(eL.clock) && popL >= eL.bar.w && popL < eL.bar.w + 20, JSON.stringify([eB.bar, eL.bar, eL.desk, eL.clock, popL]));
  check("the dock moves to a side and keeps room there", eD.dock.x < 20 && eD.dock.h > eD.dock.w && eD.desk.x > eD.dock.w && eT.bar.y === 0 && eT.desk.x === 0 && eT.desk.y === eT.bar.h, JSON.stringify([eD.dock, eD.desk, eT.bar, eT.desk]));
  // The screensaver and the lock: Omarchy's commands bring them up; a key ends the first, Enter the second while no password is set.
  await sh("omarchy-launch-screensaver force"); await sleep(1500); const sv1 = await page.evaluate(() => window.locker.saving && getComputedStyle(document.getElementById("saver")).display === "block");
  await page.keyboard.press("a"); await sleep(400); const sv2 = await page.evaluate(() => window.locker.saving);
  check("the screensaver comes up and a key ends it", sv1 && !sv2, sv1 + " " + sv2);
  await sh("omarchy-system-lock"); await sleep(2000); const lockA = await page.evaluate(() => ({ on: window.locker.locked, ph: document.querySelector("#lock .ph").textContent }));
  await page.keyboard.type("xy"); const lkDots = await page.evaluate(() => document.querySelector("#lock .dots").textContent.length), lkWins = await page.evaluate(() => window.tiler.windows().length);
  await page.keyboard.press("Enter"); await sleep(600); const lockB = await page.evaluate(() => window.locker.locked);
  check("the lock comes up, takes the keys, and opens on Enter while no password is set", lockA.on && /No password/.test(lockA.ph) && lkDots === 2 && !lockB, JSON.stringify(lockA) + " " + lkDots + " " + lockB);
  await sh("echo 'user:lock me 7' | sudo chpasswd; omarchy-system-lock"); await sleep(2000); await page.keyboard.type("nope"); await page.keyboard.press("Enter"); await sleep(4000);
  const lockC = await page.evaluate(() => ({ on: window.locker.locked, ph: document.querySelector("#lock .ph").textContent })); await page.keyboard.type("lock me 7"); await page.keyboard.press("Enter"); await sleep(4000);
  const lockD = await page.evaluate(() => window.locker.locked); await sh("sudo passwd -d user >/dev/null; sudo passwd -l user >/dev/null");
  check("with a password set, a wrong one is refused and the right one opens", lockC.on && /failed \(1\)/.test(lockC.ph) && !lockD, JSON.stringify(lockC) + " " + lockD);
  // Capture > Text: drag a region over a terminal, and its words are on the clipboard (tesseract comes as an add-on).
  await sh("setsid -f foot -a ocrtest -e bash -c 'clear; echo; echo; echo \"   HELLO UNOMARCHY 12345\"; echo; sleep 300' >/dev/null 2>&1"); await sleep(5000); await sh("setsid -f omarchy-capture-text >/dev/null 2>&1 </dev/null"); await sleep(2500);
  const ocrBox = await page.evaluate(() => { const c = [...document.querySelectorAll("#desktop canvas")].pop().getBoundingClientRect(); return { x: c.left, y: c.top }; });
  await page.mouse.move(ocrBox.x + 4, ocrBox.y + 20); await page.mouse.down(); await page.mouse.move(ocrBox.x + 300, ocrBox.y + 60, { steps: 4 }); await page.mouse.move(ocrBox.x + 620, ocrBox.y + 120, { steps: 4 }); await page.mouse.up();
  let ocr = ""; for (let i = 0; i < 40 && !/HELLO/.test(ocr); i++) { await sleep(2000); ocr = await sh("wl-paste -n 2>/dev/null | head -c 100").catch(() => ""); }
  check("Capture > Text reads a dragged region into the clipboard", /HELLO UNOMARCHY 12345/.test(ocr), ocr); await sh("pkill -f 'sleep 300'; true");
  // Last, because it takes the machine's passwordless sudo away: the red mark asks for a password and then sudo needs it.
  await page.mouse.click(await page.evaluate(() => { const r = document.querySelector("#indc .lit button").getBoundingClientRect(); return (r.left + r.right) / 2; }), 15); await sleep(900); const asks = await page.evaluate(() => document.querySelector("#list.ask .ph")?.textContent);
  for (let i = 0; i < 2; i++) { await page.keyboard.type("try me 42"); await page.keyboard.press("Enter"); await sleep(400); } await wait(() => !document.querySelector("#indc .lit button"), null, 20000);
  const sudoNow = await sh("sudo -n true 2>/dev/null && echo open || echo asks; echo 'try me 42' | sudo -S -k id -u 2>/dev/null; echo nope | sudo -S -k id -u 2>/dev/null || echo refused; omarchy-sudo-passwordless --active && echo active || echo inactive");
  check("the passwordless-sudo mark asks for a password, sets it, and sudo then needs it", asks === "New password for sudo..." && sudoNow.replace(/\s+/g, " ") === "asks 0 refused inactive", `${asks}; ${sudoNow.replace(/\s+/g, " ")}`);
  const unknown = await page.evaluate(() => window.hyprUnknown || []); check("nothing asked hyprctl for something the page does not answer", unknown.length === 0, unknown.join("; ").slice(0, 200));
  // Rows that cannot work here stay listed, dim, with the reason, and do nothing when clicked.
  await page.evaluate(() => window.menu.open({ menu: "setup.security" })); await sleep(600);
  const na = await page.evaluate(() => [...document.querySelectorAll("#menu .row")].map((r) => ({ off: r.classList.contains("off"), label: r.querySelector(".lb").textContent, why: r.querySelector(".dt")?.textContent || "" })));
  const fido = na.find((r) => /fido/i.test(r.label)), agent = na.find((r) => /agent/i.test(r.label));
  check("a menu row that cannot work here is dim and says why", !!fido && fido.off && /hardware/.test(fido.why) && !!agent && !agent.off && !agent.why, JSON.stringify(na).slice(0, 300));
  const winsBefore = await page.evaluate(() => window.tiler.windows().length); await page.evaluate(() => document.querySelector("#menu .row.off").click()); await sleep(900);
  check("clicking it does nothing", await page.evaluate((n) => window.menu.opened && window.tiler.windows().length === n, winsBefore));
  // The machine is stored in the browser and comes back after a reload, the home folder too, and the page has root again.
  await page.evaluate(() => window.menu.close?.()); await sh("echo 'try me 42' | sudo -S -k sh -c 'echo kept > /etc/unomarchy-test'; echo mine > ~/unomarchy-test.txt; sync"); await sleep(2500);
  await page.reload(); await page.waitForFunction(() => window.bootErr || window.readyMs, null, { timeout: 240000 });
  const back = (await sh("cat /etc/unomarchy-test 2>/dev/null || echo none; cat ~/unomarchy-test.txt 2>/dev/null || echo none; sudo -n true 2>/dev/null && echo root || echo noroot; passwd -S user 2>/dev/null | cut -d' ' -f2")).replace(/\s+/g, " ");
  check("after a reload the machine is as it was left, and the page has root", back === "kept mine root P" && (await page.evaluate(() => window.kept().kept)), back);
  // Reset This Machine is in Omarchy's System menu, and a start that fails with a stored machine offers the two ways out.
  await page.evaluate(() => window.menu.open({ menu: "system" })); await sleep(700); const sysRows = await page.evaluate(() => [...document.querySelectorAll("#menu .row .lb")].map((r) => r.textContent)); await page.evaluate(() => window.menu.close());
  // A page handed to the visitor's own browser: `unomarchy-open` opens a tab of this browser; a refused tab becomes a link to click.
  const outTab = page.context().waitForEvent("page", { timeout: 15000 }).then(async (x) => { const u = x.url(); await x.close().catch(() => {}); return u; }).catch(() => "no tab"); await sh("unomarchy-open https://example.com/"); const outUrl = await outTab;
  const held = await page.evaluate(async () => { const real = window.open; window.open = () => null; try { await window.sh("unomarchy-open https://example.net/x"); await new Promise((r) => setTimeout(r, 400)); const t = document.getElementById("toast"); return t.style.display + " " + (t.querySelector("a")?.href || ""); } finally { window.open = real; document.getElementById("toast").style.display = "none"; } });
  const outApp = await sh("grep -c '^Exec=unomarchy-open' ~/.local/share/applications/unomarchy-own-browser.desktop; grep -c 'open-outside' ~/.config/chromium-flags.conf");
  check("a page opens in the visitor's own browser, or as a link when the tab is refused", /^https:\/\/example\.com\/?$/.test(outUrl) && held === "block https://example.net/x" && outApp === "1\n1", `${outUrl}; ${held}; ${outApp.replace("\n", "/")}`);
  check("System has Reset This Machine", sysRows.includes("Reset This Machine") && sysRows.includes("Lock"), sysRows.join(", "));
  await sh("echo 'try me 42' | sudo -S -k rm -f /usr/share/omarchy/shell/plugins/menu/MenuModel.js; sync"); await sleep(2500); await page.reload(); await page.waitForFunction(() => window.bootErr || window.readyMs, null, { timeout: 240000 }); await sleep(300);
  // A delayed pack update used to replace the entire recovery interface.
  await page.evaluate(() => { window.swStats = { chunks: 100, arrived: 3 }; });
  await sleep(1100);
  const outs = await page.evaluate(() => ({ err: !!window.bootErr, b: [...document.querySelectorAll("#boot button")].map((b) => b.textContent) })); check("a stored machine that fails to start offers a visit without it and its deletion", outs.err && outs.b.length === 2, JSON.stringify(outs));
  page.once("dialog", (d) => d.accept()); await page.evaluate(() => document.querySelectorAll("#boot button")[1].click()); await sleep(2500); await page.waitForFunction(() => window.bootErr || window.readyMs, null, { timeout: 240000 });
  const clean = (await sh("[ -e /usr/share/omarchy/shell/plugins/menu/MenuModel.js ] && echo model; cat /etc/unomarchy-test 2>/dev/null || echo none; sudo -n true && echo root")).replace(/\s+/g, " ");
  check("deleting it starts a clean machine", clean === "model none root" && !(await page.evaluate(() => window.bootErr)), clean);
  check("reset approval is consumed by this reload", await page.evaluate(() =>
    !history.state?.unomarchyResetAt && !localStorage.getItem("unomarchy.wipe")));
  await page.evaluate(() => window.menu.close());
  // Appearance > Top Bar and Dock apply at once; the editor rows have an editor; the home folders are there.
  const look = () => page.evaluate(() => ({ bg: document.getElementById("bar").dataset.bg, bar: getComputedStyle(document.getElementById("bar")).display !== "none", dock: window.dock.opened, h: document.getElementById("desktop").offsetHeight }));
  const h0 = (await look()).h; await sh("omarchy-bar background glassy"); await sleep(1500); const lk1 = await look();
  await sh("omarchy-toggle-bar"); await sleep(1500); const lk2 = await look(); await sh("omarchy-toggle-bar"); await sleep(1500); const lk3 = await look();
  check("the bar's background and Hide Bar apply at once", lk1.bg === "glassy" && !lk2.bar && lk2.h > h0 && lk3.bar && lk3.h === h0, JSON.stringify([lk1, lk2, lk3]));
  await sh("omarchy-dock visibility always"); await sleep(1500); const dk1 = await look(); await sh("omarchy-dock visibility off"); await sleep(1500); const dk2 = await look();
  await sh("omarchy-dock visibility first-app; omarchy-bar background none"); await sleep(1500);
  check("the dock's visibility applies at once", dk1.dock && dk1.h < h0 && !dk2.dock && dk2.h === h0, JSON.stringify([dk1, dk2]));
  const home = await sh("ls -d ~/Pictures ~/Videos >/dev/null 2>&1 && echo dirs; e=$(cat ~/.local/state/omarchy/defaults/editor); command -v $e >/dev/null && echo editor:$e");
  check("the home folders and a default editor that exists", /dirs/.test(home) && /editor:\w+/.test(home), home);
  check("no page errors", errors.length === 0, errors.join("; "));
  // The ways out of a broken machine: a reset link while a stored machine starts, and ?wipe=1, which leaves the address once done.
  await page.goto(`http://localhost:${PORT}/fast.html?image=${IMG}&net=0&sw=0&idle=0`);
  check("a stored machine shows a reset link while it starts", await page.waitForSelector("#bootreset", { state: "attached", timeout: 30000 }).then(() => true, () => false));
  await page.goto(`http://localhost:${PORT}/options.html?track=0`);
  await page.selectOption("#keep", "wipe");
  check("reset requests cannot be copied from options", await page.isDisabled("#copy") && !(await page.textContent("#link")).includes("wipe=1"));
  const resetURL = await page.getAttribute("#go", "href");
  check("reset preserves the tracking opt-out", new URL(resetURL).searchParams.get("track") === "0");
  await page.evaluate(async () => {
    const disk = await (await navigator.storage.getDirectory()).getDirectoryHandle("kwdisk", { create: true });
    await disk.getFileHandle("reset-marker", { create: true });
    // Old builds stored this across tabs. It must never bypass confirmation.
    localStorage.setItem("unomarchy.wipe", "1");
  });
  const marker = () => page.evaluate(async () => {
    const disk = await (await navigator.storage.getDirectory()).getDirectoryHandle("kwdisk", { create: true });
    try { await disk.getFileHandle("reset-marker"); return true; }
    catch (e) { if (e.name === "NotFoundError") return false; throw e; }
  });
  for (const accept of [false, true]) {
    let prompted = false;
    page.once("dialog", async d => {
      prompted = d.type() === "confirm" && d.message().includes("Delete the saved machine");
      await (prompted && accept ? d.accept() : d.dismiss());
    });
    await page.goto(`http://localhost:${PORT}/fast.html?image=${IMG}&net=0&sw=0&idle=0&wipe=1`);
    await page.waitForFunction(() => window.bootErr || window.readyMs, null, { timeout: 120000 });
    check("reset asks before deleting and leaves the address", prompted && !new URL(page.url()).searchParams.has("wipe"));
    check(accept ? "confirmation clears the stored disk" : "cancelling preserves the disk", (await marker()) === !accept);
  }
  check("and the clean machine starts", await page.waitForFunction(() => window.bootErr || window.readyMs, null, { timeout: 120000 }).then(() => page.evaluate(() => !window.bootErr), () => false));
  // The opt-ins apply to a disposable visit only. Reopen the stored machine
  // with the same options to verify that its files and Chromium flags survived.
  await sh("echo saved > ~/visit-marker; sync");
  const visit = async keep => {
    await page.goto(`http://localhost:${PORT}/fast.html?image=${IMG}&keep=${keep}&net=0&sw=0&idle=0&warm=0&boost=1&scroll=instant`);
    await page.waitForFunction(() => window.bootErr || window.readyMs, null, { timeout: 180000 });
    if (await page.evaluate(expected => window.bootErr || window.kept().kept !== expected, Boolean(keep))) throw Error("Unexpected persistence state");
  };
  await visit(0);
  check("disposable gzip uses the guest timeout wrapper",
    await sh("command -v uno-gzip") === await sh("echo ~/.unomarchy-fast-bin/uno-gzip"));
  check("disposable Chromium gets instant scrolling and gzip pipes round-trip",
    await sh("set -o pipefail; test ! -f ~/visit-marker && grep -qx -- --disable-smooth-scrolling ~/.config/chromium-flags.conf && printf 'test bytes' | uno-gzip | gzip -dc | gzip | uno-gzip -d") === "test bytes");
  await visit(1);
  check("saved guest keeps its file and ignores disposable options",
    await sh("! command -v uno-gzip && ! grep -qx -- --disable-smooth-scrolling ~/.config/chromium-flags.conf && cat ~/visit-marker") === "saved");
  check("no page errors during disposable and saved visits", errors.length === 0, errors.join("; "));
} catch (e) { check("the run finished", false, String(e).slice(0, 300)); }
await page.screenshot({ path: ROOT + "test/last-fast.png" }).catch(() => {});
await browser.close(); srv.kill(); console.log(failed ? `\n${failed} failed` : "\nall passed"); process.exit(failed ? 1 : 0);
