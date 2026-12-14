// The page-drawn shell (fast.html). See the comment at the top of fast.html for what this is and is not.
import { createKernel, createAudioOut } from "/vendor/unkernel/web.mjs";
import { standbyBrowser, launcherRefresh, browserLifecycle, warmDelay, renderScale, serialized, cropCanvas } from "/fast-performance.mjs";
import { track } from "/track.mjs";
import { createStreamLink, createWland } from "/vendor/wland/client.mjs";
import { createTiler, parseBindings, workspaceBindings, matches } from "/fast-wm.mjs";
import { createMenu, loadModel } from "/fast-menu.mjs";
import { createAppGrid } from "/fast-apps.mjs";
import { createPicker } from "/fast-picker.mjs";
import { createBluetooth } from "/fast-bt.mjs";
import { createList, createDock } from "/fast-extra.mjs";
import { createLock } from "/fast-lock.mjs";
import { createPanels, qmlLib } from "/fast-panels.mjs";
track("desktop_start", { options: location.search.slice(1) });

const $ = (id) => document.getElementById(id), q = new URLSearchParams(location.search), t0 = performance.now(), mark = window.mark = {};
const store = { get: (k, d) => { try { return localStorage.getItem("unomarchy." + k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem("unomarchy." + k, v); } catch {} } };
// The machine's disk is stored in this browser (OPFS) and comes back at the next visit: the home folder, what was installed,
// /etc, the add-ons. ?keep=0: a machine in memory, for this visit. ?wipe=1, or
// `unomarchy-reset` inside: the stored disk is deleted before the start.
const keep = q.has("keep") ? q.get("keep") === "1" : store.get("keep", "1") === "1"; let kept = keep, keptWhy = "", slow = 0;
let textPx = Math.min(20, Math.max(9, +(q.get("text") || store.get("text", "14")) || 14));   // Omarchy's own text size (its default is 12)
const metaSuper = (q.get("super") || store.get("super", "alt")) === "meta";                     // which key is SUPER: Alt/Option (default) or Meta/Cmd
// Where the last visit stopped. A browser that ends a tab (too much memory, a crashed GPU process) loads the page again without a
// word, and from outside that looks like "it keeps restarting". The page writes down how far it got and how long it ran; a visit that
// did not end by the visitor leaving is reported at the next start (on the start screen, in a note once the desktop is up, and
// in window.lastStop), so that the place it dies can be read off a phone.
// An isolated local trial can run alongside a real desktop. Never consume
// or overwrite that desktop's shared last-visit record.
const trail = (() => {
  if (location.pathname === "/watch-probe" || location.pathname === "/agent-lab") return { at() {}, stop: null, text: "" };
  let prev = null; try { prev = JSON.parse(store.get("trail", "null")); } catch {} const began = Date.now(), stop = prev && !prev.left ? { ...prev, n: (prev.n || 0) + 1 } : null; let stage = "page loaded", left = false;
  const put = () => { if (!left) store.set("trail", JSON.stringify({ stage, ran: Math.round((Date.now() - began) / 1000), n: stop ? stop.n : 0, left: false, wins: document.querySelectorAll("#desktop canvas").length, hidden: document.hidden })); };
  put(); setInterval(put, 2000); addEventListener("pagehide", () => { left = true; store.set("trail", JSON.stringify({ left: true })); });
  const text = stop ? `Last visit stopped by itself: ${stop.ran} s in, at "${stop.stage}"${stop.wins ? ", " + stop.wins + " windows open" : ""}${stop.hidden ? ", tab in the background" : ""} (${stop.n} in a row).` : "";
  if (text) { const b = document.getElementById("boot"); if (b) b.textContent += "\n" + text; }
  return { at: (st) => { stage = st; put(); }, stop, text }; })();
window.lastStop = trail.stop;
// A phone or tablet: its browser ends a tab that takes too much memory and loads it again (seen on iOS as "it keeps restarting"), so
// the machine gets 1 GB there unless ?mem says otherwise; and typing comes from an on-screen keyboard (softKeys, below).
const PHONE = /iPhone|iPad|iPod|Android/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
// The on-screen keyboard. wland keeps a hidden editable element and shows the keyboard only for an app that asks through Wayland's
// text-input protocol; a terminal does not, so a touch on a window asks for it here. An on-screen keyboard also sends keys without a
// physical key's code (iOS: an empty code; Android: no key at all, only the text), which wland cannot map: each character becomes
// the key presses of a US keyboard, with Shift where the character needs it.
const softKeys = (root) => { const sink = [...document.querySelectorAll('[contenteditable="true"][inputmode]')].find((e) => e.getAttribute("aria-hidden") === "true"); if (!sink) return false;
  const PLAIN = "`1234567890-=[]\\;',./", SHIFT = "~!@#$%^&*()_+{}|:\"<>?", CODES = ["Backquote", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0", "Minus", "Equal", "BracketLeft", "BracketRight", "Backslash", "Semicolon", "Quote", "Comma", "Period", "Slash"];
  const NAMED = { Enter: "Enter", Backspace: "Backspace", Tab: "Tab", Escape: "Escape", " ": "Space", ArrowLeft: "ArrowLeft", ArrowRight: "ArrowRight", ArrowUp: "ArrowUp", ArrowDown: "ArrowDown", Delete: "Delete" };
  const codeOf = (ch) => { if (NAMED[ch]) return [NAMED[ch], false]; if (/^[a-z]$/.test(ch)) return ["Key" + ch.toUpperCase(), false]; if (/^[A-Z]$/.test(ch)) return ["Key" + ch, true]; let i = PLAIN.indexOf(ch); if (i >= 0) return [CODES[i], false]; i = SHIFT.indexOf(ch); return i >= 0 ? [CODES[i], true] : null; };
  const fire = (type, code, key, shiftKey) => sink.dispatchEvent(new KeyboardEvent(type, { code, key, shiftKey, bubbles: true, cancelable: true }));
  const press = (ch) => { const c = codeOf(ch); if (!c) return false; if (c[1]) fire("keydown", "ShiftLeft", "Shift", true); fire("keydown", c[0], ch, c[1]); fire("keyup", c[0], ch, c[1]); if (c[1]) fire("keyup", "ShiftLeft", "Shift", false); return true; };
  window.softType = (text) => [...text].map((ch) => press(ch === "\n" ? "Enter" : ch));
  addEventListener("keydown", (e) => { if (!e.isTrusted || e.target !== sink || e.code || e.isComposing || e.keyCode === 229 || e.ctrlKey || e.metaKey || e.altKey) return; if (press(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  sink.addEventListener("beforeinput", (e) => { if (!e.isTrusted || sink.inputMode !== "text" || !sink.dataset.soft) return; const t = e.inputType; let done = false;
    if (t === "insertText" && e.data) done = [...e.data].map(press).some(Boolean); else if (t === "deleteContentBackward") done = press("Backspace"); else if (t === "insertLineBreak" || t === "insertParagraph") done = press("Enter");
    if (done) e.preventDefault(); }, true);
  // A touch on a window raises the keyboard (it must be asked for inside the touch itself); a touch on the wallpaper or the bar lowers it.
  root.addEventListener("pointerup", (e) => { if (e.pointerType === "mouse") return; if (e.target?.tagName === "CANVAS") { sink.dataset.soft = "1"; sink.inputMode = "text"; sink.blur(); sink.focus({ preventScroll: true }); } else if (sink.dataset.soft) { delete sink.dataset.soft; sink.inputMode = "none"; sink.blur(); } }, true);
  return true; };
// A page handed to the visitor's own browser (a new tab, at that browser's speed). Asked from the machine, so the browser may refuse
// the new tab as a pop-up: then the address is offered as a link to click.
const openOutside = (url) => { url = /^https?:\/\//i.test(url || "") ? url : "about:blank"; let w = null; try { w = window.open(url, "_blank"); if (w) w.opener = null; } catch {} (window.opened9 ||= []).push({ url, tab: !!w }); if (w) return true;
  const t = $("toast"), a = Object.assign(document.createElement("a"), { href: url, target: "_blank", rel: "noopener noreferrer", textContent: url === "about:blank" ? "a new tab" : url.replace(/^https?:\/\//, "").slice(0, 60) }); a.style.color = "var(--accent)"; a.onclick = () => (t.style.display = "none");
  t.replaceChildren("Your browser held the new tab back. Open ", a); t.style.display = "block"; clearTimeout(toast.t); toast.t = setTimeout(() => (t.style.display = "none"), 20000); return false; };
const toast = (m, ms = 3200) => { const t = $("toast"); t.textContent = m; t.style.display = "block"; clearTimeout(toast.t); toast.t = setTimeout(() => (t.style.display = "none"), ms); };
const sq = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
// Omarchy's sizes all follow the text size: Style.space(px) is px * size / 12 and each font token is a rounded multiple of the size.
let BAR = 30; const applyText = (px) => { const st = document.documentElement.style, f = (m) => Math.max(1, Math.round(px * m)) + "px", sp = (n) => Math.max(1, Math.round(n * px / 12)) + "px"; BAR = Math.round(26 * px / 12);
  for (const [k, v] of Object.entries({ bar: BAR + "px", text: px + "px", s: String(px / 12), "f-caption": f(0.833), "f-body-small": f(0.917), "f-body": f(1), "f-subtitle": f(1.083), "f-title": f(1.167), "f-heading": f(1.333), "f-display": f(2), "f-icon-large": f(1.5), "f-bar-icon": Math.round(13 * px / 12) + "px",
    "hero-slot": Math.round(Math.round(px * 2) * 7 / 6) + "px", gap: sp(14), sp2: sp(2), sp4: sp(4), sp6: sp(6), sp7: sp(7), sp8: sp(8), sp10: sp(10), sp12: sp(12), sp14: sp(14),
    dim: "color-mix(in srgb, var(--foreground) 62%, transparent)", sect: "color-mix(in srgb, var(--foreground) 55%, transparent)", "normal-b": "color-mix(in srgb, var(--foreground) 40%, transparent)", hover: "color-mix(in srgb, var(--foreground) 8%, transparent)", "hover-b": "color-mix(in srgb, var(--foreground) 25%, transparent)", selected: "color-mix(in srgb, var(--foreground) 18%, transparent)" })) st.setProperty("--" + k, v); };
applyText(textPx);
const desk = $("desktop");
document.body.dataset.bar ||= "top"; document.body.dataset.dock ||= "bottom";
const size = () => { const cl = document.body.classList, full = cl.contains("full"), pos = document.body.dataset.bar, side = document.body.dataset.dock, bar = full || cl.contains("nobar") ? 0 : BAR, dk = $("dock"), always = !full && cl.contains("dockalways");
  const shelfH = always && side === "bottom" ? (dk.offsetHeight || 0) + 10 : 0, shelfW = always && side !== "bottom" ? (dk.offsetWidth || 0) + 10 : 0, vert = pos === "left" || pos === "right";
  desk.style.left = (pos === "left" ? bar : 0) + (side === "left" ? shelfW : 0) + "px"; desk.style.top = (pos === "top" ? bar : 0) + "px"; desk.style.width = innerWidth - (vert ? bar : 0) - shelfW + "px"; desk.style.height = innerHeight - (vert ? 0 : bar) - shelfH + "px"; }; size(); addEventListener("resize", size);
// The clock, in Omarchy's formats (Qt's date format letters). The right button walks its ring of presets, as its bar does.
const two = (n) => String(n).padStart(2, "0");
const isoWeek = (d) => { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7)); return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7); };
const qtDate = (d, f) => { const ap = /AP|ap/.test(f.replace(/'[^']*'/g, "")), L = (o) => d.toLocaleDateString("en", o), h12 = d.getHours() % 12 || 12;
  return f.replace(/'([^']*)'|dddd|ddd|dd|d|MMMM|MMM|MM|M|yyyy|yy|HH|H|hh|h|mm|m|ss|s|ww|AP|ap/g, (t, lit) => (lit !== undefined ? lit : { dddd: L({ weekday: "long" }), ddd: L({ weekday: "short" }), dd: two(d.getDate()), d: d.getDate(), MMMM: L({ month: "long" }), MMM: L({ month: "short" }), MM: two(d.getMonth() + 1), M: d.getMonth() + 1,
    yyyy: d.getFullYear(), yy: two(d.getFullYear() % 100), HH: two(d.getHours()), H: d.getHours(), hh: two(ap ? h12 : d.getHours()), h: ap ? h12 : d.getHours(), mm: two(d.getMinutes()), m: d.getMinutes(), ss: two(d.getSeconds()), s: d.getSeconds(), ww: two(isoWeek(d)), AP: d.getHours() < 12 ? "AM" : "PM", ap: d.getHours() < 12 ? "am" : "pm" }[t])); };
let clockFormat = store.get("clock", "dddd HH:mm"), clockRing = ["dddd HH:mm", "d MMMM 'W'ww yyyy"];
// A narrow screen cannot hold Omarchy's bar as it is: the three groups would run into each other. fitBar gives up the least
// needed first, step by step, until they clear: the start-up text and the long clock, the widgets by the clock, the empty workspaces, then every workspace but the one shown.
let barStep = 0, barWatch = null, clockVertical = "HH\n\u2014\nmm"; const barUp = () => /^(left|right)$/.test(document.body.dataset.bar); const barClash = () => { const v = barUp(), r = (q) => { let left = Infinity, right = -Infinity; for (const n of document.querySelectorAll(`#bar ${q} button`)) { if (n.closest(".off")) continue; const b = n.getBoundingClientRect(); if (b.width) { left = Math.min(left, v ? b.top : b.left); right = Math.max(right, v ? b.bottom : b.right); } } return { left, right }; }, l = r(".l"), c = r(".c"), e = r(".r"); return l.right + 6 > c.left || c.right + 6 > e.left; };
const fitBar = () => { const bar = $("bar"); for (barStep = 0; ; barStep++) { bar.className = barStep ? "n" + barStep : ""; drawClock(); if (barStep >= 4 || !barClash()) break; } barWatch?.takeRecords(); };
// The clock's zone: the browser's, or the one chosen in Setup > Region > Timezone (kept here; the machine's /etc/localtime follows it).
const browserZone = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; } })(); let clockZone = store.get("zone", "");
const zoneNow = () => { if (!clockZone || clockZone === browserZone) return new Date(); try { return new Date(new Date().toLocaleString("en-US", { timeZone: clockZone })); } catch { return new Date(); } };
const drawClock = () => { const t = qtDate(zoneNow(), barUp() ? clockVertical : barStep ? "HH:mm" : clockFormat); if ($("clock").textContent !== t) $("clock").textContent = t; };
const tick = () => { const before = $("clock").textContent.length; drawClock(); if ($("clock").textContent.length !== before) fitBar(); }; tick(); setInterval(tick, 1000);
addEventListener("resize", () => fitBar()); barWatch = new MutationObserver(() => fitBar()); barWatch.observe($("bar"), { childList: true, subtree: true, attributes: true, attributeFilter: ["style"] });
const fail = (title, detail) => { document.body.classList.add("boot-failed"); window.bootErr = `${title}: ${detail}`; const b = $("boot"); b.textContent = `${title}. ${detail}`; b.style.opacity = 1; console.error(title, detail); rescue(); };
// A stored machine can be the reason a start fails or hangs (something inside was broken, or an update did not sit well with
// it). The way out is offered on the spot: one visit without it, or deleting it.
const rescue = (why) => { const b = $("boot"); if (!keep || b.querySelector("button") || document.body.classList.contains("ready")) return; b.style.pointerEvents = "auto"; b.style.flexDirection = "column"; b.style.gap = "14px"; b.style.opacity = 1;
  if (why) { const p = document.createElement("div"); p.textContent = why; b.append(p); }
  const row = document.createElement("div"); row.style.cssText = "display:flex;gap:10px"; const btn = (label, fn) => { const x = document.createElement("button"); x.textContent = label; x.style.cssText = "font:inherit;color:inherit;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.3);border-radius:6px;padding:6px 12px;cursor:pointer"; x.onclick = fn; row.append(x); };
  btn("Start without the stored machine", () => { window.leaving = true; const u = new URL(location.href); u.searchParams.set("keep", "0"); location.href = u.href; });
  btn("Delete the stored machine and start clean", () => { if (!confirm("Delete this machine as stored in this browser (files, settings, installed software)?")) return; store.set("wipe", "1"); window.leaving = true; const u = new URL(location.href); u.searchParams.delete("keep"); location.href = u.href; });
  $("bootreset")?.remove(); b.append(row); };
// The same way out from the first second, for a visitor who knows the machine inside is broken: shown while it starts,
// only when this browser holds a stored machine.
if (keep) navigator.storage?.getDirectory?.().then((d) => d.getDirectoryHandle("kwdisk")).then(() => { if (document.body.classList.contains("ready") || $("boot").querySelector("button")) return;
  const a = document.createElement("button"); a.id = "bootreset"; a.textContent = "Broke it? Reset this machine";
  a.onclick = () => { if (!confirm("Delete this machine as stored in this browser (files, settings, installed software) and start a clean one?")) return; store.set("wipe", "1"); window.leaving = true; location.reload(); };
  document.body.append(a); }, () => {});

// What Omarchy's app library reads from the desktop entries, as one list (its DesktopEntries is Qt's).
const APPS_PY = String.raw`
import os, json, glob, shutil
dirs = [os.path.expanduser("~/.local/share/applications")] + [d + "/applications" for d in os.environ.get("XDG_DATA_DIRS", "/usr/local/share:/usr/share").split(":") if d]
seen = {}
for d in dirs:
    for f in sorted(glob.glob(d + "/**/*.desktop", recursive=True)):
        i = os.path.relpath(f, d)[:-8].replace("/", "-")
        if i in seen: continue
        e, sec = {}, None
        try:
            for line in open(f, encoding="utf-8", errors="replace"):
                line = line.rstrip("\n")
                if line.startswith("["): sec = line; continue
                if sec != "[Desktop Entry]" or "=" not in line or line.startswith("#"): continue
                k, v = line.split("=", 1); e.setdefault(k.strip(), v.strip())
        except Exception: continue
        seen[i] = e
out = []
for i, e in seen.items():
    if e.get("Type", "Application") != "Application" or e.get("NoDisplay", "").lower() == "true" or e.get("Hidden", "").lower() == "true": continue
    only = [x for x in e.get("OnlyShowIn", "").split(";") if x]; no = [x for x in e.get("NotShowIn", "").split(";") if x]
    if (only and "Hyprland" not in only) or "Hyprland" in no: continue
    if e.get("TryExec") and not shutil.which(e["TryExec"]): continue
    out.append({"id": i, "name": e.get("Name", i), "genericName": e.get("GenericName", ""), "comment": e.get("Comment", ""), "keywords": [x for x in e.get("Keywords", "").split(";") if x], "icon": e.get("Icon", ""), "terminal": e.get("Terminal", "").lower() == "true", "exec": e.get("Exec", ""), "wmClass": e.get("StartupWMClass", "")})
print(json.dumps(out))
`;
// An icon name to a picture, by the rules of Omarchy's own index (AppLibrary.qml, iconIndexScanCommand): the
// user's icon folders before the system's, a drawing (svg) before a bitmap, Adwaita and hicolor before
// other themes within a folder, and the largest bitmap.
const ICONS_PY = String.raw`
import os, sys, json, base64, re
names = set(json.loads(sys.argv[1])); home = os.path.expanduser("~")
dirs = [home + "/.icons", os.environ.get("XDG_DATA_HOME", home + "/.local/share") + "/icons"] + [d + "/icons" for d in os.environ.get("XDG_DATA_DIRS", "/usr/local/share:/usr/share").split(":") if d]
best = {}
def offer(name, path, d):
    png = not path.endswith(".svg"); tier = 0 if re.search(r"/(Adwaita|AdwaitaLegacy|hicolor)/", path) else 2 if "/HighContrast/" in path else 1
    m = re.search(r"/(\d+)x\d+[@/]", path) if png else None; sz = int(m.group(1)) if m else 0
    b = best.get(name)
    if b is None: best[name] = (path, png, d, tier, sz)
    elif not png:
        if b[1] or (d == b[2] and tier < b[3]): best[name] = (path, False, d, tier, 0)
    elif b[1] and (d < b[2] or (d == b[2] and (tier < b[3] or (tier == b[3] and sz > b[4])))): best[name] = (path, True, d, tier, sz)
for d, base in enumerate(dirs):
    if not os.path.isdir(base): continue
    for root, _, files in os.walk(base, followlinks=True):
        if "/apps" not in root and "/devices" not in root: continue
        for f in files:
            n, x = os.path.splitext(f)
            if n in names and x in (".svg", ".png"): offer(n, root + "/" + f, d)
for n in names:
    if n in best: continue
    if n.startswith("/") and os.path.isfile(n): best[n] = (n, True, 0, 0, 0); continue
    for b in ["/usr/share/pixmaps"]:
        for x in (".svg", ".png"):
            if os.path.isfile(f"{b}/{n}{x}"): best.setdefault(n, (f"{b}/{n}{x}", True, 9, 0, 0))
# Names the index above does not hold (an icon theme's other folders), as the toolkit's own lookup finds them.
missing = {n for n in names if n not in best and not n.startswith("/")}
if missing:
    for d, base in enumerate(dirs):
        if not os.path.isdir(base): continue
        for root, _, files in os.walk(base, followlinks=True):
            if "/symbolic" in root: continue
            for f in files:
                n, x = os.path.splitext(f)
                if n in missing and x in (".svg", ".png"): offer(n, root + "/" + f, d)
out = {}; mime = {".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp"}
for n, b in best.items():
    m = mime.get(os.path.splitext(b[0])[1].lower())
    if m and os.path.getsize(b[0]) < 600000: out[n] = "data:" + m + ";base64," + base64.b64encode(open(b[0], "rb").read()).decode()
print(json.dumps(out))
`;

async function main() {
  // Which of the three things is missing is said, with what to do about it: "needs a current browser" told a phone's owner nothing.
  const inApp = /FBAN|FBAV|Instagram|Line\/|Twitter|TikTok|; wv\)|MicroMessenger|Telegram/i.test(navigator.userAgent), phone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
  if (typeof WebAssembly !== "object") return fail("This browser cannot run it", "It has no WebAssembly.");
  if (typeof SharedArrayBuffer !== "function" || !self.crossOriginIsolated) return fail("This browser cannot run it", inApp ? "This is an app's built-in browser, which lacks what the machine needs. Open this address in Chrome, Safari or Firefox itself." : "It lacks shared memory between threads (cross-origin isolation). A current Chrome, Edge, Firefox or Safari has it; a browser built into another app often does not.");
  if (typeof WebAssembly.Suspending !== "function") return fail("This browser cannot run it", phone ? "It lacks a WebAssembly feature the machine needs (JSPI). On an iPhone or iPad every browser uses Safari's engine, and that has it from iOS 27." : "It lacks a WebAssembly feature the machine needs (JSPI). A current Chrome, Edge or Firefox has it; please update the browser.");
  // serve.mjs supplies its own same-origin relay. Public pages use the visitor's saved choice.
  // An explicit relay overrides both. net=0 always wins.
  const relayOf = (v) => (!v ? null : v === "1" ? "ws://127.0.0.1:7878/" : /^\/[\w./-]*$/.test(v) || /^ws:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/$/.test(v) ? v : null);
  const relay = q.get("net") === "0" ? null : relayOf(q.get("relay")) || window.UNOMARCHY_LOCAL_RELAY || relayOf(store.get("relay", ""));
  const image = /^[\w.-]+\.erofs$/.test(q.get("image") || "") ? q.get("image") : (window.UNOMARCHY_IMAGE || "arch.erofs");

  // ---- what the machine asks of the page: Omarchy's shell (omarchy-shell) and Hyprland (hyprctl) ----
  const shellLog = window.shellLog = [], hyprLog = window.hyprLog = [];
  // What the machine asked of the page, and whether the page had an answer (window.callLog; 1 = no such call here).
  const callLog = window.callLog = [], called = (kind, args, r) => { if (callLog.length > 800) callLog.shift(); callLog.push({ kind, call: args.join(" ").slice(0, 200), ok: r !== 1 && !(typeof r === "string" && /^unknown request/.test(r)) }); return r; };
  let menu = null, grid = null, picker = null, bt = null, list = null, dock = null, tiler = null, wl = null; let openPanel = () => false;
  const nativeMode = q.get("native") ?? (store.get("browserChoice", "") ? "1" : "0");
  let webBrowser, earlyWeb, refreshTiles = () => {};
  const createDesktop = () => createTiler({ container: desk, onChange: () => refreshTiles(), superHeld: (e) => (metaSuper ? e.metaKey : e.altKey) });
  function startEarlyWeb() {
    if (nativeMode !== "early" || earlyWeb) return;
    size();
    tiler = createDesktop();
    earlyWeb = loadWeb();
  }
  async function loadWeb() {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "/fast-native.css";
    try {
      const loaded = new Promise((ok, no) => { css.onload = ok; css.onerror = no; });
      document.head.append(css);
      const [{ installNative }] = await Promise.all([import("/fast-native.mjs"), loaded]);
      webBrowser = installNative({ tiler, store, notify: toast, bar: $("ws").parentElement, autoOpen: nativeMode !== "1", starting: nativeMode === "early" && !window.readyMs,
        openLinux: () => detach("omarchy-launch-browser"),
        openGuest: url => detach(url ? "chromium " + sq(url) : "chromium") });
      if (nativeMode !== "1") {
        mark.web = Math.round(performance.now() - t0);
        performance.mark("unomarchy-web-mounted");
      }
      fitBar();
    } catch (e) { console.warn("Unomarchy Web unavailable", e); }
  }
  // A persistent image upgrade can reload the page. Wait for its check before accepting input.
  if (!keep) startEarlyWeb();
  const notInFast = (what) => { toast(`${what} is part of Omarchy's own shell, which this fast mode does not run.`); return 1; };
  function shellCall(args) {
    const [target, method, ...rest] = args; shellLog.push(args.join(" ").slice(0, 300)); if (shellLog.length > 400) shellLog.shift();
    if (!menu) return 1;
    if (/theme|background|style|reload/i.test(args.join(" "))) themeSoon();
    if (target === "nightlight" && method === "refresh") return "ok\n";
    if (target === "lock" && method === "lock") { window.unomarchy?.lock(); return "ok\n"; }
    if (target === "omarchy.clock" && method === "refresh") { window.unomarchy?.zone(); return "ok\n"; }
    // The page's own stand-ins for programs that are not here (guest-fast.sh): the screen recorder, omasnap, hyprpicker.
    if (target === "unomarchy") { const u = window.unomarchy; if (!u) return 1;
      if (method === "record") { if (rest[0] === "status") return u.recording() ? "recording\n" : "idle\n"; if (rest[0] !== "stop" || u.recording()) u.record(); return "ok\n"; }
      if (method === "screensaver") { u.screensaver(rest[0] === "force"); return "ok\n"; }
      if (method === "reset") { u.reset(); return "ok\n"; }
      if (method === "open") { openOutside(rest[0] || ""); return "ok\n"; }
      if (method === "shot") { u.shot(); return "ok\n"; } if (method === "pick") { u.pick(); return "ok\n"; } return 1; }
    if (target === "omarchy.bar" && method === "syncHidden") { window.syncBarHidden?.(); return "ok\n"; }
    if (target === "omarchy.indicators") { window.refreshReminder?.(); window.refreshSudo?.(); return "ok\n"; }
    if (target === "shell") {
      if (method === "ping") return "ok\n";
      if (method === "reloadConfig") { window.reloadShellConfig?.(); return "ok\n"; }   // omarchy-bar and omarchy-dock say this after writing shell.json
      if (method === "rescanPlugins") return "ok\n";
      // Appearance > Top Bar > Indicators > Clock: omarchy-bar set omarchy.clock format "<Qt date format>".
      if (method === "setBarWidget" && rest[0] === "omarchy.clock" && rest[1] === "format" && rest[2]) { let f = rest[2]; try { const v = JSON.parse(f); if (typeof v === "string") f = v; } catch {} clockFormat = f; store.set("clock", clockFormat);   /* the value arrives as JSON */ if (!clockRing.includes(clockFormat)) clockRing = [clockFormat, ...clockRing.slice(1)]; tick(); return "ok\n"; }
      if (method === "applyTheme") { try { window.applyColors?.(atob(rest[0] || "")); } catch {} return "ok\n"; }   // omarchy-theme-set hands the new colours over
      if (method === "themeIntroBusy") return "false\n";
      if (method === "listPlugins") return "omarchy.menu\n";
      if ((method === "summon" || method === "toggle" || method === "show") && rest[0] === "omarchy.image-picker") { let pl = {}; try { pl = JSON.parse(rest[1] || "{}"); } catch {} if (menu.opened) menu.close(); if (grid.opened) grid.close(); picker.open(pl.source); return "ok\n"; }
      if ((method === "summon" || method === "toggle" || method === "show") && rest[0] === "omarchy.bluetooth") { if (menu.opened) menu.close(); if (grid.opened) grid.close(); method === "toggle" ? bt.toggle() : bt.open(); return "ok\n"; }
      if ((method === "summon" || method === "toggle" || method === "show") && openPanel(rest[0], method)) return "ok\n";
      if (method === "summon" || method === "toggle" || method === "show") { if (rest[0] === "omarchy.menu") { method === "toggle" ? menu.toggle(rest[1] || "{}") : menu.open(rest[1] || "{}"); return "ok\n"; } return notInFast(rest[0] || "That panel"); }
      if (method === "hide") { if (rest[0] === "omarchy.menu") menu.close(); return "ok\n"; }
      if (method === "call" && rest[0] === "omarchy.menu") { if (rest[1] === "refresh") refreshSources(); return "ok\n"; }
      return 1;
    }
    if (target === "omarchy.dock") { if (method === "apps") { if (menu.opened) menu.close(); grid.toggle(); } return "ok\n"; }
    if (target === "omarchy.menu") { if (method === "refresh") refreshSources(); return "ok\n"; }
    if (target === "notifications") { const N = window.notes9; if (!N) return 1;
      if (/^(dismissAll|dismissOne|act)$/.test(method)) { N.dismiss(method === "dismissAll"); return "ok\n"; }
      if (method === "isDnd") return N.dnd ? "true\n" : "false\n";
      if (method === "toggleDnd" || method === "setDnd") { N.setDnd(method === "setDnd" ? /^(1|true|on)$/.test(rest[0] || "") : !N.dnd); return "ok\n"; }
      if (method === "showHistory" || method === "keyboard") { N.history(); return "ok\n"; } }
    if (target === "background") return "ok\n";                 // wallpaper transitions: the page shows the new one when it is set

    return 1;
  }
  const winAddress = (key) => "0x" + [...String(key)].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7).toString(16).padStart(8, "0");
  const clients = () => tiler.windows().map((w) => { const r = tiler.frame(w.key)?.getBoundingClientRect() || { x: 0, y: 0, width: 0, height: 0 };
    return { address: winAddress(w.key), mapped: true, hidden: false, at: [Math.round(r.x), Math.round(r.y)], size: [Math.round(r.width), Math.round(r.height)], workspace: { id: w.ws, name: String(w.ws) }, floating: !!tiler.frame(w.key)?.classList.contains("floating"),
      monitor: 0, class: w.appId || "", title: w.title || "", initialClass: w.appId || "", initialTitle: w.title || "", pid: 0, xwayland: false, pinned: false, fullscreen: tiler.frame(w.key)?.classList.contains("full") ? 2 : 0, focusHistoryID: w.focused ? 0 : 1, _key: w.key, _focused: w.focused }; });
  const strip = (c) => { const { _key, _focused, ...rest } = c; return rest; };
  const monitor = () => ({ id: 0, name: "TAB-1", description: "Browser tab", make: "unomarchy", model: "page", serial: "", width: innerWidth, height: innerHeight, refreshRate: 60, x: 0, y: 0, activeWorkspace: { id: tiler.workspace(), name: String(tiler.workspace()) },
    specialWorkspace: { id: 0, name: "" }, reserved: ((p) => [p === "left" ? BAR : 0, p === "top" ? BAR : 0, p === "right" ? BAR : 0, p === "bottom" ? BAR : 0])(document.body.dataset.bar), scale: 1, transform: 0, focused: true, dpmsStatus: true, vrr: false, disabled: false, currentFormat: "XRGB8888", availableModes: [`${innerWidth}x${innerHeight}@60.00Hz`] });
  const workspaces = () => { const cs = tiler.windows(), ids = new Set([tiler.workspace(), ...tiler.occupied()]); return [...ids].sort((a, b) => a - b).map((id) => ({ id, name: String(id), monitor: "TAB-1", monitorID: 0, windows: cs.filter((w) => w.ws === id).length, hasfullscreen: false, lastwindow: "", lastwindowtitle: "", ispersistent: false })); };
  const focusWhere = (sel) => { const cs = clients(), m = /^(address|class|title|initialclass|initialtitle|pid):(.*)$/i.exec(sel || ""); let c = null;
    if (m) { const k = m[1].toLowerCase(), v = m[2]; c = cs.find((x) => (k === "address" ? x.address === v : new RegExp(v.startsWith("^") ? v : "^" + v + "$", "i").test(String(k === "class" || k === "initialclass" ? x.class : x.title)))); }
    if (c) { tiler.go(c.workspace.id); tiler.focusKey(c._key); } return !!c; };
  const DIRS = { l: "l", r: "r", u: "u", d: "d", left: "l", right: "r", up: "u", down: "d" };
  function dispatch(text) {   // a Hyprland dispatcher: Lua, as Omarchy's scripts write it, or the older words
    const s = String(text).trim(); let m;
    if ((m = /hl\.dsp\.exec_cmd\(\s*(["'])([\s\S]*)\1\s*\)/.exec(s)) || (m = /^exec\s+()([\s\S]+)$/.exec(s))) return void detach(m[2].replace(/\\(["'\\])/g, "$1"));
    if (/window\.close\(|^killactive/.test(s)) return void tiler.close();
    if ((m = /focus\(\s*\{\s*workspace\s*=\s*"?([\w+-]+)"?/.exec(s)) || (m = /^workspace\s+(\S+)/.exec(s))) { const v = m[1]; return void (/^[me]?\+1$/.test(v) ? tiler.goRelative(1) : /^[me]?-1$/.test(v) ? tiler.goRelative(-1) : /^previous/.test(v) ? tiler.goPrevious() : tiler.go(+v)); }
    if ((m = /focus\(\s*\{\s*direction\s*=\s*"(\w+)"/.exec(s)) || (m = /^movefocus\s+(\w+)/.exec(s))) return void tiler.focusDir(DIRS[m[1]]);
    if ((m = /focus\(\s*\{\s*window\s*=\s*"([^"]+)"/.exec(s)) || (m = /^focuswindow\s+(.+)$/.exec(s))) return void focusWhere(m[1]);
    if ((m = /window\.fullscreen\(\s*\{\s*mode\s*=\s*"(\w+)"/.exec(s)) || (m = /^fullscreen\s*(\d?)/.exec(s))) return void tiler.fullscreen(m[1] === "maximized" || m[1] === "1" ? "maximized" : "fullscreen");
    if (/window\.float\(|^togglefloating/.test(s)) return void tiler.toggleFloating();
    if (/layout\(\s*"togglesplit"|^togglesplit|^layoutmsg\s+togglesplit/.test(s)) return void tiler.toggleSplit();
    if ((m = /window\.move\(\s*\{\s*workspace\s*=\s*"?(\d+)"?(?:[^}]*follow\s*=\s*(\w+))?/.exec(s)) || (m = /^movetoworkspace(silent)?\s+(\d+)/.exec(s))) return void (m[0].startsWith("move") ? tiler.moveTo(+m[2], !m[1]) : tiler.moveTo(+m[1], m[2] !== "false"));
    if ((m = /window\.swap\(\s*\{\s*direction\s*=\s*"(\w+)"/.exec(s)) || (m = /^swapwindow\s+(\w+)/.exec(s))) return void tiler.swapDir(DIRS[m[1]]);
    return "unknown";
  }
  // `hyprctl binds`, in Hyprland's plain form. Every binding is reported the way Hyprland reports a Lua one
  // (dispatcher __lua), which Omarchy's keybindings list then explains from the Lua files themselves.
  const MODMASK = { SHIFT: 1, CTRL: 4, CONTROL: 4, ALT: 8, SUPER: 64 };
  const bindsText = () => (window.bindings || []).map((b) => { const parts = b.combo.split("+").map((x) => x.trim()), key = parts.pop(), mask = parts.reduce((m, x) => m | (MODMASK[x.toUpperCase()] || 0), 0);
    return `bind\n\tmodmask: ${mask}\n\tsubmap: \n\tkey: ${key}\n\tkeycode: 0\n\tcatchall: false\n\tdescription: ${b.desc}\n\tdispatcher: __lua\n\targ: \n`; }).join("\n");
  function hyprOne(a, json) {
    if (a[0]?.includes("/") && /^[a-z-]*\//.test(a[0])) { const k = a[0].indexOf("/"); if (a[0].slice(0, k).includes("j")) json = true; a[0] = a[0].slice(k + 1); }
    while (a[0]?.startsWith("-")) { const f = a.shift(); if (f === "-j" || /^-[a-z]*j/.test(f)) json = true; }
    const cmd = a.shift() || "", tail = a.filter((x) => x !== "-j"), rest = tail.join(" "), J = (v) => JSON.stringify(v, null, 2) + "\n"; if (a.includes("-j")) json = true;
    // hyprsunset's part of hyprctl: the night light is the page's warm filter, on below 6000 K (omarchy-toggle-nightlight).
    if (cmd === "hyprsunset") { const u = window.unomarchy; if (!u) return null; if (tail[0] === "identity") { u.night(false); return "ok\n"; } if (tail[0] === "temperature") { if (tail[1]) { u.night(+tail[1] < 6000); return "ok\n"; } return (u.nightOn() ? "4000" : "6500") + "\n"; } return null; }
    hyprLog.push(`${cmd} ${rest}`.slice(0, 300)); if (hyprLog.length > 600) hyprLog.shift();
    switch (cmd) {
      case "clients": return J(clients().map(strip));
      case "activewindow": { const c = clients().find((x) => x._focused); return J(c ? strip(c) : {}); }
      case "monitors": return J([monitor()]);
      case "workspaces": return J(workspaces());
      case "activeworkspace": return J(workspaces().find((w) => w.id === tiler.workspace()));
      case "layers": return J({ "TAB-1": { levels: { 0: [], 1: [], 2: [], 3: [] } } });
      case "devices": return json ? J({ mice: [], keyboards: [{ address: "0x1", name: "page-keyboard", rules: "", model: "", layout: "us", variant: "", options: "", active_keymap: "English (US)", capsLock: false, numLock: false, main: true }], tablets: [], touch: [], switches: [] })
        : "Keyboards:\n\tKeyboard at 1:\n\t\tpage-keyboard\n\t\t\trules: r \"\", m \"\", l \"us\", v \"\", o \"\"\n\t\t\tactive keymap: English (US)\n\t\t\tmain: yes\n";
      case "binds": return json ? J([]) : bindsText();
      case "version": return J({ branch: "", commit: "", version: "0.57.2", tag: "unomarchy-page", flags: [] });
      case "cursorpos": return J({ x: Math.round(window.lastPointer?.x || 0), y: Math.round(window.lastPointer?.y || 0) });
      case "splash": return "unomarchy: the page is the window manager\n";
      case "getoption": if (/animations[.:]enabled/.test(rest)) { const on = !document.body.classList.contains("noanim"); return J({ option: rest, int: on ? 1 : 0, bool: on, set: true }); }
        return J(/kb_layout/.test(rest) ? { option: rest, str: "us", set: true } : /kb_(variant|options|model)/.test(rest) ? { option: rest, str: "", set: false } : /general[.:]layout/.test(rest) ? { option: rest, str: "dwindle", set: true }
        : { option: rest, int: rest.includes("gaps_out") ? 10 : rest.includes("gaps_in") ? 5 : rest.includes("border_size") ? 2 : 0, set: true });
      case "getprop": return J({});
      case "reload": themeSoon(); animSoon(); return "ok\n";
      case "keyword": case "setprop": case "notify": case "dismissnotify": case "switchxkblayout": case "hyprsunset": case "setcursor": case "output": case "hyprpaper": return "ok\n";
      case "dispatch": case "eval": { if (dispatch(rest) === "unknown") (window.hyprUnknown ||= []).push(rest.slice(0, 200)); return "ok\n"; }
      default: (window.hyprUnknown ||= []).push(`${cmd} ${rest}`.slice(0, 200)); return null;
    }
  }
  function hyprCall(args) {
    if (!tiler) return 1; const a = [...args]; let json = false, batch = false;
    while (a[0]?.startsWith("-")) { const f = a.shift(); if (f === "--batch") batch = true; else if (f === "-i" || f === "--instance") a.shift(); else if (/^-[a-z]*j/.test(f)) json = true; }
    if (batch) return a.join(" ").split(";").map((c) => hyprOne(c.trim().split(/\s+/), json) ?? "unknown request\n").join("\n\n");
    const r = hyprOne(a, json); return r === null ? 1 : r;
  }
  // Appearance > Animations: Omarchy's toggle is a file (omarchy-hyprland-toggle no-animations) and a reload.
  const animSoon = () => setTimeout(async () => { try { document.body.classList.toggle("noanim", (await out("omarchy-hyprland-toggle-enabled no-animations && echo off || echo on")).trim() === "off"); menu?.evaluateGuards?.(); } catch {} }, 150);
  let themeTimer = 0; const themeSoon = () => { clearTimeout(themeTimer); themeTimer = setTimeout(() => window.refreshTheme?.(), 400); };

  // The service worker brings what a start reads in one stream and keeps it in this browser (sw.js). ?sw=0 leaves it out.
  let swOn = false; const packId = image + "~fast";
  if (q.get("sw") !== "0" && "serviceWorker" in navigator) {
    try { const reg = await navigator.serviceWorker.register("/sw.js"); await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) await Promise.race([new Promise((r) => navigator.serviceWorker.addEventListener("controllerchange", r, { once: true })), new Promise((r) => setTimeout(r, 4000))]);
      (navigator.serviceWorker.controller || reg.active)?.postMessage({ type: "image", image, fast: true });
      navigator.serviceWorker.addEventListener("message", (e) => { if (e.data?.type === "stats") window.swStats = e.data.stats[packId] || e.data.stats[image]; });
      swOn = window.swOn = !!navigator.serviceWorker.controller;
    } catch (e) { console.warn("no service worker:", e); }
  } else if (q.get("sw") === "0") { try { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); } catch {} }
  // While the system arrives: how much of it is here.
  const arriving = setInterval(() => { try { navigator.serviceWorker?.controller?.postMessage({ type: "stats" }); const st = window.swStats; if (st?.chunks && st.arrived < st.chunks && !window.readyMs) $("boot").textContent = `Getting the system… ${Math.round(st.arrived / 4)} of ${Math.round(st.chunks / 4)} MB`; } catch {} }, 500);

  let vm;
  try {
    if (q.get("wipe") === "1" || store.get("wipe", "0") === "1") { try { await (await navigator.storage.getDirectory()).removeEntry("kwdisk", { recursive: true }); } catch (e) { if (e?.name !== "NotFoundError") console.warn("wipe", e); } store.set("wipe", "0");
      if (q.get("wipe") === "1") { const u = new URL(location.href); u.searchParams.delete("wipe"); history.replaceState(null, "", u.href); } }   // or a reload would wipe the new machine too
    slow = setTimeout(() => rescue("This is taking longer than it should."), +(q.get("slow") || 75) * 1000);
    const armLab = location.pathname === "/agent-lab" && !keep && !relay && document.querySelector('meta[name="arm-lab"]');
    const boot = (disk) => createKernel({ ...(armLab ? { kernel: new URL("/agent-arm.wasm", location.href).href } : {}), distro: new URL("/" + image + (swOn ? "?pack=fast" : ""), location.href).href, shm: true, worker: true, bluetooth: true, sound: (window.audio9 = createAudioOut()),
      // On an iPhone or iPad the tab was ended and loaded again, over and over, with the GPU on (also with a 768 MB machine) and not with
      // ?gpu=0 (seen on one iPhone, 2026-12-12; which part of the GPU path is too much there is not known). Off there unless ?gpu=1.
      ...((q.get("gpu") ? q.get("gpu") !== "0" : !IOS) ? { gl: true, gpu: true, ...(q.get("va") !== "0" ? { va: true } : {}), ...(q.get("vk") === "1" ? { vk: true } : {}) } : {}),   // a GPU for the apps, on the page's WebGL2 (?gpu=0: software)
      commands: { "shell-page": (c) => called("shell", c.args, shellCall(c.args)), "hypr-page": (c) => called("hypr", c.args, hyprCall(c.args)),
        // An add-on the image lacks, fetched on first use and unpacked over / (tools/make-addon.sh NAME; the guest's ffmpeg stand-in asks).
        "addon-page": async (c) => { const name = c.args[0]; if (!["ffmpeg", "capture", "mise"].includes(name)) return 1; try { const parts = [];
            for (let i = 0; i < 9; i++) { const r = await fetch(`/addon-${name}.txz.${i}`); if (!r.ok || /html/.test(r.headers.get("content-type") || "")) break; parts.push(new Uint8Array(await r.arrayBuffer())); }
            if (!parts.length) return 1; const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; }
            const r = await vm.exec("bash", ["-c", ENV + "sudo tar -xJ -C / --keep-directory-symlink && sudo ldconfig"], { input: all }); return r?.code ?? r?.exitCode ?? 0; } catch (e) { console.warn("add-on " + name + ":", e); return 1; } },
        // slurp's and grim's work (above): "region" prints the dragged rectangle, "grab GEOMETRY FILE" writes it as a PNG.
        "capture-page": async (c) => { try { const k = window.capture9; if (!k) return 1; if (c.args[0] === "region") { const r = await k.region(); return r ? r + "\n" : 1; } if (c.args[0] === "grab" && /^\/tmp\/[\w.-]+$/.test(c.args[2] || "")) { await k.grab(c.args[1], c.args[2]); return 0; } } catch (e) { console.warn("capture", e); } return 1; },
        "notify-page": async (c) => { const parts = []; for await (const ch of c.stdin) parts.push(ch); try { notify(JSON.parse(await new Blob(parts).text())); } catch {} return 0; } },
      ...(disk ? { disks: [{ kind: "data", template: "bundled", backend: "opfs" }] } : {}),
      // unkernel itself falls back to a disk in memory when the stored one is held (another tab) or refused (a private window), and says so here.
      log: (m) => { if (/\[net\] wisp .*(unavailable|connection closed)/.test(String(m))) window.onRelay?.(false); else if (/\[net\] wisp connected/.test(String(m))) window.onRelay?.(true);
        const w = /data disk: not attached persistently: (\w+)/.exec(String(m)); if (w) { kept = false; keptWhy = w[1] === "DiskInUseError" ? "This machine is open in another tab, so this visit's changes are not kept." : "This browser gave no storage, so this visit's changes are not kept."; }
        // The browser gave the stored disk no more room: every further write fails, the machine's file system stops taking changes, and nothing more of this visit is kept.
        if (/QuotaExceededError/.test(String(m))) { if (window.diskFull) return; window.diskFull = true; store.set("full", "1"); kept = false; keptWhy = "This browser has no storage left for the machine."; setTimeout(() => window.onDiskFull?.(), 0); }
        console.error(m); },
      ...(relay ? { net: { kind: "net", backend: { kind: "wisp", servers: new URL(relay, location.href.replace(/^http/, "ws")).href } } } : {}),
      ...(q.has("profile") ? { profile: { insns: +q.get("profile") || 1000000 } } : {}),
      memoryMiB: +(q.get("mem") || (PHONE ? 1024 : 2048)), cpus: +(q.get("cpus") || Math.min(4, navigator.hardwareConcurrency || 2)) });
    // The stored disk can be refused (a private window, no OPFS) or held (this page is open in another tab): then a machine in memory.
    // After a visit that ran out of storage the stored disk would stop taking writes again within seconds, which leaves a machine
    // that cannot save anything, anywhere. The next visit runs in memory and says why; the one after tries the disk again.
    const wasFull = keep && store.get("full", "0") === "1"; if (wasFull) { store.set("full", "0"); kept = false; keptWhy = "This browser's storage was full last time, so this visit is not kept. Free disk space on your computer and reload, or use System > Reset This Machine."; }
    try { vm = await boot(keep && !wasFull); } catch (e) { if (!keep) throw e; console.warn("stored disk:", e); kept = false; keptWhy = /InUse|in use|held/i.test(e?.name + " " + e?.message) ? "Open in another tab, so this visit's changes are not kept." : "This browser gave no storage, so this visit's changes are not kept."; vm = await boot(false); }
  } catch (e) { return fail("The machine did not start", String(e?.message || e)); }
  window.vm = vm; mark.boot = Math.round(performance.now() - t0); $("boot").textContent = "Starting Omarchy…" + (trail.text ? "\n" + trail.text : ""); trail.at("linux up, starting the desktop");
  const dec = new TextDecoder(), str = (x) => (typeof x === "string" ? x : dec.decode(x));
  const ENV = ". ~/.desktop-env 2>/dev/null; ";
  // The stored disk brings back every change to the machine, the home folder's too. The page needs root at each start, so the
  // image's passwordless sudo comes back if it was taken away (the password that was set stays).
  const ROOT_BACK = "if [ -e /var/lib/unomarchy/kw-user.off ]; then mv -f /var/lib/unomarchy/kw-user.off /etc/sudoers.d/kw-user; rm -f /etc/sudoers.d/unomarchy-page; fi";
  // A new image under the stored changes: what was changed in the old system (packages, libraries, /etc) may not fit the new
  // one, so only the home folder is carried over. The changes are a plain tree on the data disk; the rest of it is removed
  // there and the machine is started again, once (unkernel notes the update in /run/kw-overlay.note, and only on that boot).
  const NEW_IMAGE = String.raw`grep -qs 'image updated' /run/kw-overlay.note || exit 0
u=/data/distros/$(cat /usr/lib/kw-distro)/upper; [ -d "$u" ] || exit 0
find "$u" -mindepth 1 -maxdepth 1 ! -name home -exec rm -rf {} +
sync; echo carried`;
  if (kept) { try { const r = await vm.exec("bash", ["-c", NEW_IMAGE], { user: "root" }); if (/carried/.test(str(r?.stdout || "")) && sessionStorage.getItem("unomarchy-carried") !== "1") { sessionStorage.setItem("unomarchy-carried", "1"); store.set("updated", "1");
        $("boot").textContent = "Updating Omarchy…"; await vm.requestSync?.(); await new Promise((r) => setTimeout(r, 1500)); window.leaving = true; location.reload(); return; } } catch (e) { console.warn("new image:", e); } }
  startEarlyWeb();
  sessionStorage.removeItem("unomarchy-carried"); if (store.get("updated", "0") === "1") { store.set("updated", "0"); setTimeout(() => toast("Omarchy was updated. Your home folder was kept; software installed into the system was not.", 9000), 7000); }
  // unkernel's safe mode: the stored changes would not boot (a broken shell or C library), so it started the plain image in memory and left them alone.
  if (keep) { try { const r = await vm.exec("bash", ["-c", ROOT_BACK + "; kw-overlay status 2>/dev/null | head -1"], { user: "root" }); if (kept && /safe mode/.test(str(r?.stdout || ""))) { kept = false; keptWhy = "The stored machine could not start, so this is a clean one for this visit. System > Reset This Machine deletes the stored one."; } if (kept && !/Firefox/.test(navigator.userAgent)) navigator.storage?.persist?.().catch(() => {}); } catch (e) { console.warn("root back:", e); } }
  // Room for the stored disk. Chromium reports "usage + 10 GiB" whatever the truth (so that a private window cannot be told apart, where the
  // real limit is a fraction of memory, about 1 GB): there the only signal is the refused write. Elsewhere the estimate is asked every minute.
  const room = async () => { try { const e = await navigator.storage.estimate(); return Math.round(((e.quota || 0) - (e.usage || 0)) / 1048576); } catch { return Infinity; } };
  let roomWarned = false; const fullNote = () => window.notify9?.({ id: "disk-full", summary: "This browser's storage is full", body: "The machine cannot save changes any more, and nothing further from this visit is kept. Free disk space on your computer, then reload the page.", urgency: 2, timeout: 0 }) ?? toast("This browser's storage is full: the machine cannot save changes any more.", 15000);
  window.onDiskFull = fullNote;
  if (kept && !window.chrome) { const look = async () => { const mb = await room(); if (window.diskFull || roomWarned || mb > 500) return; roomWarned = true; (window.notify9 || ((n) => toast(n.summary + ". " + n.body, 12000)))({ id: "disk-room", summary: "Little browser storage left", body: `About ${Math.max(0, mb)} MB remain for this machine. When it runs out, changes stop being saved. Free disk space on your computer.`, urgency: 1, timeout: 15000 }); }; setTimeout(look, 15000); setInterval(look, 60000); }
  // The internet, said once the desktop has settled: how to go online when the machine is offline, and whether the relay answers.
  { const how = { label: "How to connect", run: () => window.open(relay?.startsWith("ws://") ? "/internet.html?relay=" + encodeURIComponent(relay) : "/internet.html", "_blank") };
    const say = (summary, body, actions = [how]) => (window.notify9 || ((n) => toast(n.summary + ". " + n.body, 12000)))({ id: "net", summary, body, actions, timeout: summary === "Relay connected" ? 5000 : 20000 });
    if (!relay && q.get("net") !== "0" && store.get("netquiet", "0") !== "1") setTimeout(() => say("This machine is offline", "It goes online through a small relay you run on your own computer.", [how, { label: "Don't remind me", run: () => store.set("netquiet", "1") }]), 9000);
    // The bar's network icon is Omarchy's (panels/network/Model.js, connectionIcon): wired when the relay answers, wired with
    // a mark when it is set but not running, and "no connection" without one.
    window.netGlyph = () => (!relay ? "\u{f092e}" : up ? "\u{f0200}" : up === false ? "\u{f0202}" : "\u{f092e}");
    let up = null; window.onRelay = (now) => { if (now === up) return; up = now; try { barButtons["omarchy.network"].textContent = window.netGlyph(); } catch {} setTimeout(() => say(now ? "Relay connected" : "The relay is not running", now ? "Your browser reached the relay on your computer." : "Start it on your computer and the machine goes online by itself."), document.body.classList.contains("ready") ? 0 : 9000); };
    addEventListener("storage", (e) => { if (e.key === "unomarchy.relay" && e.newValue && !relay) say("The relay is connected", "Reload this page to go online.", [{ label: "Reload", run: () => { window.leaving = true; location.reload(); } }]); }); }
  window.kept = () => ({ kept, why: keptWhy }); if (keptWhy) setTimeout(() => toast(keptWhy, 8000), 6000);
  // out(cmd): a command's standard output. sh(cmd): output and errors together, for tests.
  // Every command the page runs in the machine, with when and how long (window.execLog): what the start costs is read from here.
  const execLog = window.execLog = [], logged = (cmd, pr) => { const e = { at: Math.round(performance.now() - t0), cmd: cmd.slice(0, 100), ms: -1 }; if (execLog.length < 600) execLog.push(e); const t = performance.now(); return pr.finally(() => { e.ms = Math.round(performance.now() - t); }); };
  const out = async (cmd, timeout = 60000) => str((await logged(cmd, vm.exec("bash", ["-c", ENV + cmd], { signal: AbortSignal.timeout(timeout), maxBuffer: 96 * 1048576 }))).stdout);
  const sh = window.sh = async (cmd, timeout = 60000) => { const r = await logged(cmd, vm.exec("bash", ["-c", ENV + cmd], { signal: AbortSignal.timeout(timeout) })); return str(r.stdout) + str(r.stderr); };
  // Run a command the way Omarchy's shell does (a login shell, detached), with nothing waiting for it.
  const standby = q.get("standby") === "1" && q.get("keep") === "0" && !PHONE && +(q.get("mem") || 2048) >= 2048
    ? standbyBrowser({ get tiler() { return tiler; }, fallback: cmd => detach(cmd), stamp: key => { mark[key] = Math.round(performance.now() - t0); } }) : null;
  const browser = browserLifecycle({
    standby,
    out, visible: () => !document.hidden && !window.leaving,
    stamp: key => { mark[key] = Math.round(performance.now() - t0); },
    requestPack() {
      const worker = swOn && navigator.serviceWorker?.controller;
      if (!worker) return false;
      worker.postMessage({ type: "more", image, fast: true });
      return true;
    }
  });
  const detach = window.detach = (cmd) => (browser.launch(cmd) ? Promise.resolve() : vm.exec("bash", ["-c", `${ENV}cd ~; setsid -f env -u MALLOC_CONF bash -lc ${sq(cmd)} >>/tmp/fast-run.log 2>&1 </dev/null`], { signal: AbortSignal.timeout(30000) }).catch((e) => console.warn("detach", cmd, e)));
  const put = (path, content) => out(`mkdir -p "$(dirname ${path})"; echo ${btoa(unescape(encodeURIComponent(content)))} | base64 -d > ${path}`);
  // Several files in one go: path -> bytes, or null where there is none.
  async function readFiles(paths) { const text = await out(`for f in ${paths.map(sq).join(" ")}; do f=$(eval echo "$f"); echo "@@"; [ -r "$f" ] && base64 -w0 "$f"; echo; done`, 120000), res = {};
    text.split("@@\n").slice(1).forEach((b, i) => { const s = b.trim(); res[paths[i]] = s ? Uint8Array.from(atob(s), (c) => c.charCodeAt(0)) : null; }); return res; }
  const utf8 = (b) => (b ? dec.decode(b) : "");
  vm.exited?.then(() => { if (!window.leaving) fail("The machine stopped", "Reload the page to start it again."); });

  // ---- windows ----
  // Workspaces as Omarchy's bar draws them (Workspaces.qml): the one shown is a glyph, the others their number, the empty ones dimmed.
  const renderBar = () => { standby?.visited(); const cur = tiler.workspace(), occ = new Set(tiler.occupied()), show = new Set([1, 2, 3, 4, 5, cur, ...occ]);
    const prepared = standby?.preparedWorkspace();
    $("ws").replaceChildren(...[...show].sort((a, b) => a - b).map((n) => {
      const b = document.createElement("button");
      b.textContent = n === cur ? "\u{f14fb}" : n === 10 ? "0" : n;
      b.className = (n === cur ? "cur " : "") + (occ.has(n) ? "occ" : "");
      if (n === prepared) {
        b.title = "Workspace 9 · Linux Chromium prepared";
        b.setAttribute("aria-label", b.title);
        b.style.textDecoration = "underline";
      }
      b.onclick = () => tiler.go(n);
      return b;
    }));
    dock?.refresh();
    document.body.classList.toggle("full", desk.classList.contains("fullscreen")); size();
    if (!mark.window && tiler.windows().some(w => !standby || w.ws === cur)) mark.window = Math.round(performance.now() - t0); };
  refreshTiles = renderBar;
  tiler ??= createDesktop();
  window.tiler = tiler;
  const gpuStat = window.gpuStat = { commits: 0, images: 0, ms: 0 };
  const pixelScale = () => renderScale(devicePixelRatio || 1, q.get("render"));
  const scaled = pixelScale() !== (devicePixelRatio || 1) || [60, 70, 85].includes(+q.get("render"));
  wl = window.wl = await createWland({ container: desk, scale: scaled ? pixelScale() : undefined, link: createStreamLink(vm.vsock.listen(1023)), decorations: "server", autoFocus: false, manageDisplay: false,
    mount: (w) => tiler.mount(w, standby?.mount(w)), unmount: (w) => tiler.unmount(w), shortcuts: { keys: false, drag: false },   // the keys and the drags are the tiler's
    buffers: { open: (h) => vm.shm.openId(h.id), view(f, off, len) { try { return f.inPlace ? f.views(off, len) : null; } catch { return null; } },
      read: async (f, off, dst) => dst.set(await f.read(off, dst.length)), close: (f) => void f.close() },
    // GPU apps: the relay names a window's buffer by its virtio-gpu resource, and unkernel's renderer hands its picture
    // over as an ImageBitmap with no readback (as unkernel's own page does, web/src/wayland/buffers.ts). Without it they draw in software.
    ...(vm.gl?.gpu ? { gpu: { resolve(ref) { gpuStat.commits++; if (ref.offset !== 0) return null; const t = performance.now(), opts = { width: ref.width, height: ref.height, opaque: ref.format === 0x34325258 || ref.format === 0x34324258, flipY: !!(ref.flags & 1) };
        const got = (img) => { if (img) gpuStat.images++; gpuStat.ms += performance.now() - t; return img; }, r = vm.gl.gpu.image(ref.resource, opts); return r instanceof Promise ? r.then(got) : got(r); }, release: (img) => img.close() } } : {}) });
  tiler.attach(wl); vm.exited?.then(() => wl.dispose()); renderBar(); window.softKeysOn = softKeys(desk);
  // A GPU-drawn app may keep a buffer bigger than its window after it shrinks and show only the top-left part of it
  // (wp_viewport's source; Chromium does on every resize down). The link carries the window's size but not that source,
  // so the whole buffer would be squeezed into the window. Where a canvas holds more than its box shows, it is laid out
  // at the buffer's own size and clipped to the box. wland sets the box again with each frame, and this follows it.
  const cropFix = canvas => {
    if (cropCanvas(canvas, pixelScale())) (window.cropStat ||= { n: 0 }).n++;
  };
  if (scaled) {
    const watch = () => matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener("change", () => {
      wl.output.setScale(pixelScale());
      desk.querySelectorAll("canvas").forEach(cropFix);
      watch();
    }, { once: true });
    watch();
  }
  new MutationObserver((list) => { const seen = new Set(); for (const m of list) { if (m.type === "childList") { for (const n of m.addedNodes) if (n.nodeType === 1) for (const c of n.tagName === "CANVAS" ? [n] : n.querySelectorAll("canvas")) seen.add(c); } else if (m.target.tagName === "CANVAS") seen.add(m.target); } seen.forEach(cropFix); })
    .observe(desk, { subtree: true, childList: true, attributes: true, attributeFilter: ["style", "width", "height"] });
  addEventListener("pointermove", (e) => { window.lastPointer = { x: e.clientX, y: e.clientY }; }, true);

  // ---- the machine's side, and Omarchy's files, at the same time ----
  const OM = "/usr/share/omarchy", BINDS = ["tiling", "applications", "utilities", "clipboard", "media"];
  const F = { colors: "~/.local/state/omarchy/current/theme/colors.toml", model: `${OM}/shell/plugins/menu/MenuModel.js`, menu: `${OM}/default/omarchy/omarchy-menu.jsonc`, user: "~/.config/omarchy/extensions/omarchy-menu.jsonc",
    lang: "~/.config/omarchy/language", search: `${OM}/shell/services/AppSearch.js`, strings: `${OM}/default/i18n/en/shell.json`, catalog: `${OM}/default/i18n/en/menu.json`, ...Object.fromEntries(BINDS.map((b) => ["b:" + b, `${OM}/default/hypr/bindings/${b}.lua`])) };
  // The weights the panels and the notification cards use, read once the desktop is up: they are not needed to draw the first screen.
  const MORE_FONTS = [["JetBrainsMono Nerd Font", "700", "/usr/share/fonts/TTF/JetBrainsMonoNerdFont-Bold.ttf"], ["JetBrainsMono Nerd Font", "600", "/usr/share/fonts/TTF/JetBrainsMonoNerdFont-SemiBold.ttf"], ["Liberation Sans", "400", "/usr/share/fonts/liberation/LiberationSans-Regular.ttf"], ["Liberation Sans", "700", "/usr/share/fonts/liberation/LiberationSans-Bold.ttf"]];
  const moreFonts = () => readFiles(MORE_FONTS.map((f) => f[2])).then(async (r) => { for (const [family, weight, path] of MORE_FONTS) if (r[path]?.length) { try { const face = new FontFace(family, r[path], { weight }); await face.load(); document.fonts.add(face); } catch (e) { console.warn("font", path, e); } } window.moreFontsAt = Math.round(performance.now() - t0); }).catch((e) => console.warn("fonts", e));
  const FONTS = [["JetBrainsMono Nerd Font", "400", "/usr/share/fonts/TTF/JetBrainsMonoNerdFont-Regular.ttf"], ["JetBrainsMono Nerd Font", "500", "/usr/share/fonts/TTF/JetBrainsMonoNerdFont-Medium.ttf"], ["omarchy", "400", "/usr/share/fonts/omarchy/omarchy.ttf"]];
  // Test TCP-only Chromium only on an explicitly disposable guest.
  const eagerV8 = !keep && q.get("keep") === "0" && q.get("sparkplug") === "1" &&
    ["127.0.0.1", "localhost"].includes(location.hostname);
  const tcpOnly = relay && q.get("keep") === "0" && q.get("quic") === "0";
  const started = (async () => { const script = await (await fetch("/guest-fast.sh")).text(); await put("/tmp/fast-start.sh", script); const tz = /^[\w+\-\/]+$/.test(clockZone || browserZone) ? clockZone || browserZone : "UTC"; const log = await sh(`UNOMARCHY_TCP_ONLY=${tcpOnly ? 1 : 0} UNOMARCHY_EAGER_V8=${eagerV8 ? 1 : 0} UNOMARCHY_TEXT=${textPx} UNOMARCHY_TZ=${tz} bash /tmp/fast-start.sh`, 180000); if (!log.includes("unomarchy-fast-started")) throw new Error(log.slice(-400)); mark.started = Math.round(performance.now() - t0); })();
  // Sound: the card is unkernel's, played by Web Audio. An image built without PipeWire's sound halves gets them (and libva) from
  // addon.txz (tools/make-addon.sh), unpacked beside the start, and the sound server is started once both are done.
  // An add-on unpacked before 2026-12-11 left its files unknown to pacman, and a stored machine still has them that way: any
  // install that brings the same library then stops with "exists in filesystem". Where an add-on's files are here without
  // their package records, the records alone are unpacked from it.
  const fixRecords = window.fixRecords = async () => { for (const [file, has, rec] of [["addon.txz", "/usr/bin/pipewire-pulse", "pipewire-pulse-"], ["addon-ffmpeg.txz", "/usr/lib/libvpx.so", "libvpx-"], ["addon-capture.txz", "/usr/bin/tesseract", "tesseract-5"]]) { try {
      if ((await out(`ls ${has}* >/dev/null 2>&1 && ! ls -d /var/lib/pacman/local/${rec}* >/dev/null 2>&1 && echo y`)).trim() !== "y") continue; const parts = [], ok = (r) => r.ok && !/html/.test(r.headers.get("content-type") || "");
      const whole = await fetch("/" + file); if (ok(whole)) parts.push(new Uint8Array(await whole.arrayBuffer())); else for (let i = 0; i < 9; i++) { const r = await fetch(`/${file}.${i}`); if (!ok(r)) break; parts.push(new Uint8Array(await r.arrayBuffer())); }
      if (!parts.length) continue; const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; }
      await vm.exec("bash", ["-c", ENV + "sudo tar -xJ -C / --keep-directory-symlink var"], { input: all, signal: AbortSignal.timeout(180000) }); } catch (e) { console.warn("add-on records " + file + ":", e); } } };
  setTimeout(fixRecords, 20000);
  // The machine's own disk (4 GB when stored, less in memory) fills with installed software; a full one fails in the middle of an
  // install with "write failed". Said once, while there is still room to act.
  let lowSaid = false; const lowDisk = window.lowDisk = async () => { try { const mb = +(await out("df -m --output=avail / | tail -1")).trim(); if (!(mb < 300) || lowSaid) return mb; lowSaid = true;
      window.notify9?.({ id: "disk-low", summary: "The machine's disk is almost full", body: `${mb} MB left. Remove software you do not need (sudo pacman -Rns NAME), or start clean with System > Reset This Machine.`, urgency: 2, timeout: 0 }); return mb; } catch { return NaN; } };
  setInterval(lowDisk, 60000);
  window.soundUp = (async () => { if (!(await out("[ -x /usr/bin/pipewire-pulse ] && [ -e /usr/lib/libva.so.2 ] && [ -e /usr/share/fonts/wenquanyi/wqy-microhei/wqy-microhei.ttc ] && echo y").catch(() => "")).trim()) { const r = await fetch("/addon.txz"); if (!r.ok) return false;
      await vm.exec("bash", ["-c", ENV + "sudo tar -xJ -C / --keep-directory-symlink"], { input: new Uint8Array(await r.arrayBuffer()), signal: AbortSignal.timeout(180000) }); }
    await started; await out("~/.unomarchy-fast-bin/unomarchy-sound-up; for i in $(seq 30); do pactl info >/dev/null 2>&1 && wpctl get-volume @DEFAULT_AUDIO_SINK@ 2>/dev/null | grep -q Volume && break; sleep 0.5; done", 60000); mark.sound = Math.round(performance.now() - t0); return true; })().catch((e) => (console.warn("sound", e), false));
  const filesRead = readFiles(Object.values(F));
  const fontsRead = readFiles(FONTS.map((f) => f[2])).then(async (r) => { for (const [family, weight, path] of FONTS) if (r[path]) { try { const face = new FontFace(family, r[path], { weight }); await face.load(); document.fonts.add(face); } catch (e) { console.warn("font", path, e); } } mark.fonts = Math.round(performance.now() - t0); }).catch((e) => console.warn("fonts", e));
  let files; try { files = await filesRead; } catch (e) { return fail("Omarchy's files could not be read", String(e?.message || e)); }
  const file = (k) => utf8(files[F[k]]);

  // ---- theme: Omarchy's current theme colours become the page's ----
  const applyColors = (toml) => { for (const m of toml.matchAll(/^(\w+)\s*=\s*"(#[0-9a-fA-F]{3,8})"/gm)) document.documentElement.style.setProperty("--" + m[1], m[2]); };
  applyColors(file("colors")); window.applyColors = applyColors;

  // ---- apps: Omarchy's desktop entries, minus the ones its own scan hides ----
  let apps = [], allApps = [], icons = {}, versions = {}; const appById = () => Object.fromEntries(apps.map((a) => [a.id, a]));
  // The list of apps and their icons take a few seconds to read from the machine after the desktop is up. What the last visit
  // read is kept in the browser (IndexedDB) and shown at once, then replaced by what this visit reads.
  const seen = { db: null, open() { return (this.db ||= new Promise((ok, no) => { const r = indexedDB.open("unomarchy-seen", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); })); },
    async get(k) { try { const d = await this.open(); return await new Promise((ok) => { const r = d.transaction("kv").objectStore("kv").get(k); r.onsuccess = () => ok(r.result); r.onerror = () => ok(undefined); }); } catch { return undefined; } },
    async set(k, v) { try { const d = await this.open(); d.transaction("kv", "readwrite").objectStore("kv").put(v, k); } catch {} } };
  let iconsRead = false, readIcons = async () => {}; const seenApps = seen.get("apps:" + image).then((v) => { if (!v || apps.length || iconsRead) return; allApps = v.allApps || []; apps = v.apps || []; icons = v.icons || {}; mark.seen = Math.round(performance.now() - t0); menu?.refreshApps(); grid?.refresh(); dock?.refresh(); });
  async function scheduleBrowser() {
    if (webBrowser?.preferred === "web" && !q.has("warm")) return;
    const policy = { warm: q.get("warm"), phone: PHONE, memory: +(q.get("mem") || (PHONE ? 1024 : 2048)),
      hostMemory: navigator.deviceMemory, connection: navigator.connection };
    if (warmDelay(policy) === null) return;
    let cached = false;
    try {
      if (swOn) {
        const cache = await caches.open("unomarchy-image-" + image);
        cached = !!(await cache.match("/__more/" + image + "~fast/done") || await cache.match("/__more/" + image + "/done"));
      }
    } catch { /* Private browsing may disable Cache Storage. */ }
    const run = () => {
      if (document.hidden) document.addEventListener("visibilitychange", run, { once: true });
      else if (webBrowser?.preferred !== "web" || q.has("warm")) void browser.warm();
    };
    setTimeout(run, warmDelay({ ...policy, cached }));
  }
  const deferLauncher = q.get("deferLauncher") === "1";
  const launcher = launcherRefresh(deferLauncher);
  async function loadApps() { await seenApps;
    const [list, hidden] = await Promise.all([out(`python3 -c ${sq(APPS_PY)}`, 120000), out(`bash ${OM}/shell/services/desktop-entries.sh Hyprland 2>/dev/null; sed 's/^/hidden\\t/' ${OM}/default/omarchy/launcher.hides 2>/dev/null`, 120000).catch(() => "")]);
    const hide = new Set(hidden.split("\n").map((l) => l.split("\t")).filter((f) => f[0] === "hidden").map((f) => f[f.length - 1].trim().replace(/\.desktop$/, "")));
    const previousIcons = deferLauncher && new Set(allApps.map(a => a.icon));
    allApps = JSON.parse(list); apps = allApps.filter((a) => !hide.has(a.id)).sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase())); mark.apps = Math.round(performance.now() - t0); menu?.refreshApps(); grid?.refresh(); dock?.refresh();
    const readVersions = () => out(`${OM}/bin/omarchy-launch-versions 2>/dev/null`, 120000).then((t) => { versions = Object.fromEntries(t.split("\n").map((l) => l.split("\t")).filter((f) => f.length >= 2).map((f) => [f[0].replace(/\.desktop$/, ""), f[f.length - 1]])); window.versions = versions; if (deferLauncher) grid?.refreshVersion(); }).catch(() => {});
    const names = [...new Set(allApps.map((a) => a.icon).filter(Boolean))];
    readIcons = serialized(async () => { try { icons = JSON.parse(await out(`python3 -c ${sq(ICONS_PY)} ${sq(JSON.stringify(names))}`, 120000)); iconsRead = true; mark.icons = Math.round(performance.now() - t0); seen.set("apps:" + image, { allApps, apps, icons }); menu?.refreshApps(); grid?.refresh(); dock?.refresh(); } catch (e) { console.warn("icons", e); } });
    // Do not defer the first scan or an icon needed by a newly installed app.
    const cached = deferLauncher && Object.keys(icons).length > 0 && names.every(name => previousIcons.has(name));
    launcher.start({ versions: readVersions, icons: () => { if (!iconsRead) void readIcons(); }, cached });
  }

  // ---- Omarchy's menu ----
  let model; try { model = loadModel(file("model")); } catch (e) { return fail("Omarchy's menu could not be read", String(e?.message || e)); }
  const parseJson = (t) => { try { return JSON.parse(t || "{}"); } catch { return {}; } };
  const flat = (o, p = "", r = {}) => { for (const [k, v] of Object.entries(o || {})) { if (v && typeof v === "object") flat(v, p + k + ".", r); else r[p + k] = String(v); } return r; };
  const focused = () => tiler.windows().find((w) => w.focused)?.key;
  const terminal = () => out("cd ~; setsid -f foot >/dev/null 2>&1 </dev/null").catch(() => {});
  function launchApp(id, label) { const a = appById()[id] || allApps.find((x) => x.id === id); if (!a) return; const cmd = a.exec.replace(/\s%[a-zA-Z]/g, "").replace(/%%/g, "%"); (window.launched ||= []).push(id);
    detach(a.terminal ? `exec omarchy-launch-tui ${cmd}` : `exec ${cmd}`); void label; }
  // A command that only asks Omarchy's shell for something is answered here, without starting a shell in the machine for it.
  const run = (cmd) => { const m = /^omarchy-shell\s+(?:-q\s+)?([\w.-]+)\s+([\w.-]+)((?:\s+(?:[\w.:-]+|'[^']*'))*)\s*$/.exec(cmd);
    if (m) { const rest = [...m[3].matchAll(/'([^']*)'|(\S+)/g)].map((x) => x[1] ?? x[2]); if (shellCall([m[1], m[2], ...rest]) !== 1) return; }
    return detach(cmd); };
  const strings = flat(parseJson(file("strings"))), tr = (k, d) => strings[k] || d;
  grid = window.grid = createAppGrid({ el: $("appgrid"), search: loadModel(file("search")), host: { textSize: textPx, apps: async () => apps, iconUrl: (n) => icons[n] || "", launch: (e) => launchApp(e.id, e.name), version: (id) => versions[id] || "", t: tr,
    restoreFocus: () => { const k = focused(); if (k) tiler.focusKey(k); }, takeFocus: () => { launcher.demand(); wl.input.blur(); } } });
  // ---- the searchable panel: emojis, the clipboard history, and what this machine has of network, display, sound and power ----
  const focusHost = { restoreFocus: () => { const k = focused(); if (k) tiler.focusKey(k); }, takeFocus: () => wl.input.blur() };
  list = window.list = createList({ el: $("list"), host: focusHost });
  // What was copied, newest first: every text the page puts on this computer's clipboard (a copy inside the machine) or pastes in.
  const clips = window.clips = []; const keepClip = (t) => { t = String(t || ""); if (!t.trim()) return; const i = clips.indexOf(t); if (i >= 0) clips.splice(i, 1); clips.unshift(t); if (clips.length > 100) clips.pop(); };
  try { const w = navigator.clipboard.writeText.bind(navigator.clipboard); navigator.clipboard.writeText = (t) => { keepClip(t); return w(t); }; } catch {}
  let emojis = null, emojiSearch = null;
  // The emojis are drawn with the machine's own emoji font, as Omarchy's panel does; it is read the first time the panel opens.
  const emojiFont = () => (emojiFont.p ||= out("fc-match -f '%{file}' 'Noto Color Emoji'").then(async (f) => { f = f.trim(); if (!/emoji/i.test(f)) return; const b = (await readFiles([f]))[f]; if (!b?.length) return; const face = new FontFace("Noto Color Emoji", b); await face.load(); document.fonts.add(face); window.emojiFontAt = Math.round(performance.now() - t0); }).catch((e) => console.warn("emoji font", e)));
  const panels = {
    "omarchy.emojis": async () => { if (!emojis) { const P = `${OM}/shell/plugins/emojis/`, r = await readFiles([P + "emojis.json", P + "EmojiSearch.js"]); emojiSearch = new Function(utf8(r[P + "EmojiSearch.js"]) + "\nreturn { parseEmojis, filterEmojis };")(); emojis = emojiSearch.parseEmojis(utf8(r[P + "emojis.json"])).map((e) => ({ label: e.e, e: e.e, k: e.k })); }
      emojiFont(); list.open({ title: "Emojis", placeholder: tr("emojis.search", "Search emojis…"), grid: true, items: emojis, filter: (items, qy) => emojiSearch.filterEmojis(items, qy, 400), empty: "No emoji matches.", onPick: (it) => setTimeout(() => { keepClip(it.e); pasteText(it.e); }, 60) }); },
    // Omarchy's reminder flow (plugins/reminders): the minutes, then the message, then omarchy-reminder itself.
    "omarchy.reminders": () => { const ask = (placeholder, onSubmit) => list.open({ id: "omarchy.reminders", title: "Reminder", ask: true, items: [], placeholder, onSubmit });
      ask(tr("reminders.minutesPrompt", "Remind in minutes..."), (text) => { if (!text.trim()) return; const minutes = /^[0-9]+$/.test(text.trim()) && +text > 0 ? text.trim() : "";
        if (!minutes) { detach(`omarchy-notification-send ${sq(tr("reminders.invalidTitle", "Invalid reminder"))} ${sq(tr("reminders.invalidBody", "Enter the number of minutes"))}`); return "stay"; }
        ask(tr("reminders.messagePrompt", "Reminder message..."), (message) => { detach(`omarchy-reminder ${minutes}${message ? " " + sq(message) : ""}`); setTimeout(() => window.refreshReminder?.(), 2500); }); return "stay"; }); },
    "omarchy.clipboard": () => { const isLink = (t) => /^(https?:\/\/|www\.)\S+$/i.test(t.trim()); const items = () => clips.map((t) => ({ label: t.replace(/\s+/g, " ").trim(), value: t }));
      const o = { id: "omarchy.clipboard", title: "Clipboard", pane: true, placeholder: tr("clipboard.search", "Search clipboard…"), items: items(), empty: tr("clipboard.empty", "Clipboard is empty"), noMatch: tr("common.noMatchesFor", "No matches for “%1”"), copyLabel: tr("common.copy", "Copy"), openLabel: tr("common.open", "Open"),
        canOpen: (it) => isLink(it.value), onOpen: (it) => window.open(it.value.trim().replace(/^www\./i, "https://www."), "_blank", "noopener"), onDelete: (it) => { const k = clips.indexOf(it.value); if (k >= 0) clips.splice(k, 1); o.items = items(); },
        onClear: () => { if (clips.length && confirm(tr("clipboard.deleteHistory", "Delete entire clipboard history?"))) { clips.length = 0; o.items = []; } },
        onPick: (it, { shift }) => setTimeout(() => { keepClip(it.value); navigator.clipboard.writeText(it.value).catch(() => {}); if (!shift) pasteText(it.value); }, 60) }; list.open(o); },
  };
  // ---- the panels that drop from the bar (fast-panels.mjs) ----
  const cfg = parseJson(await out("cat ~/.config/omarchy/shell.json 2>/dev/null || cat /usr/share/omarchy/config/omarchy/shell.json").catch(() => "{}"));
  const mime = (p) => (/\.svg$/i.test(p) ? "image/svg+xml" : /\.jpe?g$/i.test(p) ? "image/jpeg" : /\.webp$/i.test(p) ? "image/webp" : "image/png");
  const dataUrls = async (paths) => { const r = await readFiles(paths).catch(() => ({})), o = {}; for (const p of paths) if (r[p]?.length) { let b = ""; const u = r[p]; for (let i = 0; i < u.length; i += 0x8000) b += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); o[p] = `data:${mime(p)};base64,${btoa(b)}`; } return o; };
  const inTerminal = (cmd) => detach(`omarchy-launch-floating-terminal-with-presentation ${sq(cmd)}`);
  const locale = (await out(". /etc/locale.conf 2>/dev/null; echo ${LC_ALL:-${LC_MEASUREMENT:-$LANG}}").catch(() => "")).trim().replace(/^(C|POSIX)?(\..*)?$/, "en_US");   // the session's language, as Omarchy's shell has it
  // Where this browser is, for the weather: the site answers from the visitor's own address (Omarchy asks geo.omarchy.org the same thing).
  const wxState = { M: null, at: 0, data: null }; const geo = async () => (wxState.place ||= await (await fetch("/geo")).json());
  async function weather(force) { if (wxState.data && !force && Date.now() - wxState.at < 15 * 60000) return wxState.data;
    try { const P = `${OM}/shell/plugins/panels/weather/Model.js`; wxState.M ||= qmlLib(utf8((await readFiles([P]))[P])); const M = wxState.M, place = await geo(); if (!(Math.abs(place.latitude) <= 90)) return null;
      const rep = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(place.latitude)}&longitude=${encodeURIComponent(place.longitude)}&daily=weather_code,temperature_2m_max,temperature_2m_min&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day&forecast_days=4&timezone=auto`)).json();
      const current = M.openMeteoCurrentCondition(rep); if (!current) return null; const d = new Date(), today = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
      wxState.data = { M, place, current, icon: M.currentIcon(current, ""), days: M.openMeteoForecastDays(rep, today), imperial: M.shouldUseImperial(cfg.weather?.units || "", locale, place.country) }; wxState.at = Date.now(); return wxState.data; } catch (e) { console.warn("weather", e); return wxState.data; } }
  // This screen is the browser's tab: its scale is the display's pixel ratio times the browser's zoom, and only the browser can change it.
  const setScale = () => toast(`The browser's zoom is this screen's scale: ${/Mac/.test(navigator.platform) ? "Cmd" : "Ctrl"} with + or \u2212.`);
  const pops = window.pops = createPanels({ root: $("pop"), host: { tray: () => window.tray9, OM, tr, toast, sh: (cmd, ms) => out(cmd, ms || 30000).catch(() => ""), readText: async (paths) => { const r = await readFiles(paths), o = {}; for (const p of paths) o[p] = utf8(r[p]); return o; },
    takeFocus: () => wl.input.blur(), restoreFocus: () => { const k = focused(); if (k) tiler.focusKey(k); }, terminal: inTerminal, store, cache: {}, weather, imperial: () => /^[a-z]{2,3}[_-](US|LR|MM)/i.test(locale),
    weekStart: () => ({ sunday: 0, monday: 1, saturday: 6 })[String(cfg.clock?.weekStartDay || "").toLowerCase()] ?? (/^[a-z]{2,3}[_-](US|CA|MX|JP|IL|BR|AU|IN)/i.test(locale) ? 0 : 1),
    monitor: () => ({ title: "unkernel", width: Math.round(innerWidth * pixelScale()), height: Math.round(innerHeight * pixelScale()), hz: 60, scale: pixelScale() }), setScale,
    textPx: () => textPx, setTextPx: (px) => { const k = px / textPx; store.set("text", String(px)); applyText(px); size(); tiler.relayout?.(); for (const id of ["menu", "appgrid"]) $(id).style.zoom = String(px / textPx0); out(`omarchy-display-text-size ${px} >/dev/null 2>&1`).catch(() => {}); textPx = px; void k; },
    audio: async () => { const o = (await out("timeout 3 wpctl get-volume @DEFAULT_AUDIO_SINK@ 2>/dev/null").catch(() => "")).trim(), m = /Volume:\s*([\d.]+)(\s*\[MUTED\])?/.exec(o); return m ? { sink: true, volume: Math.min(1, +m[1]), muted: !!m[2] } : { sink: false, volume: 0, muted: true }; },
    audioChanged: (v, muted) => { const b = barButtons["omarchy.audio"]; if (b) b.textContent = muted || v <= 0 ? "\u{f075f}" : v >= 0.67 ? "\u{f057e}" : v >= 0.34 ? "\u{f0580}" : "\u{f057f}"; },
    agents: async () => { try { return JSON.parse((await out(`for f in ~/.local/state/omarchy/agents/accounts/*.json ~/.config/omarchy/agents/*.json; do [ -f "$f" ] && cat "$f" && echo; done 2>/dev/null | python3 -c 'import sys,json; r=[]\nfor l in sys.stdin:\n  try:\n    d=json.loads(l); r.append({"provider": d.get("providerId") or d.get("provider") or "", "name": d.get("label") or d.get("providerName") or d.get("provider") or "", "detail": d.get("plan") or ""})\n  except Exception: pass\nprint(json.dumps(r))'`)) || "[]"); } catch { return []; } },
    agentLogos: async (ids) => { const dark = (() => { const c = getComputedStyle(document.documentElement).getPropertyValue("--background").trim().replace("#", ""); return c.length < 6 || (parseInt(c.slice(0, 2), 16) * 299 + parseInt(c.slice(2, 4), 16) * 587 + parseInt(c.slice(4, 6), 16) * 114) / 1000 < 128; })(), A = `${OM}/shell/plugins/agents/assets/`;
      const r = await dataUrls(ids.flatMap((id) => [A + id + ".svg", A + id + "-light.svg"])), o = {}; for (const id of ids) o[id] = (dark ? r[A + id + ".svg"] : r[A + id + "-light.svg"]) || r[A + id + ".svg"] || r[A + id + "-light.svg"]; return o; } } });
  const textPx0 = textPx, barButtons = {};
  openPanel = (id, method) => { if (pops.has(id)) { if (menu.opened) menu.close(); if (grid.opened) grid.close(); if (list.opened) list.close(); const a = barButtons[id] || (id === "omarchy.clock" ? $("clock") : null); if (method === "toggle") pops.toggle(id, a); else pops.open(id, a); return true; }
    const f = panels[id]; if (!f) return false; const same = list.opened && list.state.o?.id === id; pops.close(); if (menu.opened) menu.close(); if (grid.opened) grid.close(); if (list.opened) list.close();
    if (!(same && method === "toggle")) Promise.resolve(f()).then(() => { if (list.state.o) list.state.o.id = id; }).catch((e) => toast(String(e?.message || e))); return true; };
  // ---- the bar's right side: the indicators this machine has something to say about (Omarchy's glyphs) ----
  // What Omarchy's default bar has on this machine (config/omarchy/shell.json): agents, Bluetooth where the browser has it, audio, network, display.
  // Its camera, keyboard layout and power widgets show nothing on a machine with one layout, no camera and no battery, and neither do they here.
  const ind = (glyph, title, id) => { const b = document.createElement("button"); b.className = "w"; b.textContent = glyph; pops.hint(b, title); b.onclick = () => shellCall(["shell", "toggle", id]); barButtons[id] = b; return b; };
  $("ind").replaceChildren(...[ind("\u{f06a9}", tr("agents.title", "Agents"), "omarchy.agents"), navigator.bluetooth ? ind("\u{f00af}", "Bluetooth", "omarchy.bluetooth") : null, ind("\u{f075f}", tr("audio.title", "Audio"), "omarchy.audio"), ind(window.netGlyph?.() || "\u{f092e}", tr("network.title", "Network"), "omarchy.network"), ind("\u{f0379}", tr("monitor.display", "Display"), "omarchy.monitor")].filter(Boolean));
  // The bar's speaker starts crossed out; once the sound server is up it shows the real volume.
  window.soundUp.then(async (ok) => { if (!ok) return; const m = /Volume:\s*([\d.]+)(\s*\[MUTED\])?/.exec(await out("timeout 3 wpctl get-volume @DEFAULT_AUDIO_SINK@ 2>/dev/null").catch(() => "")), b = barButtons["omarchy.audio"]; if (m && b) { const v = +m[1]; b.textContent = m[2] || v <= 0 ? "\u{f075f}" : v >= 0.67 ? "\u{f057e}" : v >= 0.34 ? "\u{f0580}" : "\u{f057f}"; } });
  // After the clock: the world clock, the weather once it is known, and the update mark when Omarchy has one waiting.
  const wxBtn = ind("", "", "omarchy.weather"), upBtn = document.createElement("button"); wxBtn.style.display = upBtn.style.display = "none"; upBtn.className = "w"; upBtn.textContent = "\u{f021}"; pops.hint(upBtn, tr("bar.updateAvailable", "Omarchy update available")); upBtn.onclick = () => inTerminal("omarchy-update");
  $("wid").replaceChildren(ind("\u{f01e7}", tr("elsewhen.title", "World Clock"), "omarchy.elsewhen"), wxBtn, upBtn);
  const drawWeather = async (force) => { const w = await weather(force); wxBtn.style.display = w?.icon ? "" : "none"; if (w?.icon) wxBtn.textContent = w.icon; }; window.drawWeather = drawWeather;
  setTimeout(drawWeather, 1500); setInterval(() => drawWeather(true), 15 * 60000);
  // Off unless asked for (?updates=1): the check downloads the package lists and took about a tenth of the machine while a
  // browser was starting, and an update installed in a tab is gone with the tab. Update > Omarchy in the menu still works.
  if (relay && q.get("updates") === "1") { const check = () => out("omarchy-update-available >/dev/null 2>&1 && echo yes || echo no", 120000).then((o) => { upBtn.style.display = o.trim() === "yes" ? "" : "none"; }, () => {}); setTimeout(check, 45000); setInterval(check, 6 * 3600000); }
  try { const P = `${OM}/shell/plugins/panels/clock/Model.js`, M = qmlLib(utf8((await readFiles([P]))[P])); clockRing = M.clockFormatRing(cfg.clock?.format || "dddd HH:mm", cfg.clock?.formatAlt || "d MMMM 'W'ww yyyy", M.clockFormats(false)); } catch (e) { console.warn("clock", e); }
  $("clock").onclick = () => shellCall(["shell", "toggle", "omarchy.clock"]); $("clock").oncontextmenu = (e) => { e.preventDefault(); clockFormat = clockRing[(clockRing.indexOf(clockFormat) + 1) % clockRing.length]; store.set("clock", clockFormat); tick(); };
  // ---- the dock ----
  let pinned = cfg.dock?.pinned || [];
  dock = window.dock = createDock({ el: $("dock"), host: { t: tr, hint: (el, t) => pops.hint(el, t), pinned: () => pinned, setPinned: (l) => { pinned = l; out(`python3 - <<'PY'\nimport json,os\np=os.path.expanduser("~/.config/omarchy/shell.json")\ntry: d=json.load(open(p))\nexcept Exception: d={}\nd.setdefault("dock",{})["pinned"]=${JSON.stringify(JSON.stringify(l))}\nd["dock"]["pinned"]=json.loads(d["dock"]["pinned"])\njson.dump(d,open(p,"w"),indent=2)\nPY`).catch(() => {}); },
    apps: () => allApps, iconUrl: (n) => icons[n] || "", iconsRead: () => iconsRead, windows: () => tiler.windows(), occupied: () => tiler.windows().some((w) => w.ws === tiler.workspace()), fullscreen: () => document.body.classList.contains("full"), appGrid: () => shellCall(["omarchy.dock", "apps"]),
    closeWindow: (k) => { tiler.focusKey(k); tiler.close?.(); }, focus: (k) => { const w = tiler.windows().find((x) => x.key === k); if (w) { tiler.go(w.ws); tiler.focusKey(k); } }, launch: (id, name) => launchApp(id, name) } }); dock.refresh();
  // Appearance > Top Bar and Dock: Omarchy's scripts write shell.json and say reloadConfig; the page reads it again and
  // applies it: the bar's position and background, the dock's position, visibility and background, the pinned apps. Hide Bar is a toggle file.
  const applyShellConfig = (c) => { document.body.dataset.bar = /^(bottom|left|right)$/.test(c.bar?.position) ? c.bar.position : "top"; document.body.dataset.dock = /^(left|right)$/.test(c.dock?.position) ? c.dock.position : "bottom";
    const ck = (c.bar?.layout?.center || []).find((w) => w.id === "omarchy.clock"); if (ck?.verticalFormat) clockVertical = ck.verticalFormat; fitBar(); pops?.close?.(); $("bar").dataset.bg = c.bar?.background || (c.bar?.transparent === false ? "opaque" : "none");
    const vis = c.dock?.visibility || (c.dock?.autohide === true ? "hidden" : "first-app"); document.body.classList.toggle("dockalways", vis === "always");
    if (Array.isArray(c.dock?.pinned)) pinned = c.dock.pinned; dock.configure({ visibility: vis, background: c.dock?.background || "auto" }); size(); };
  window.reloadShellConfig = async () => { try { applyShellConfig(parseJson(await out("cat ~/.config/omarchy/shell.json 2>/dev/null || cat /usr/share/omarchy/config/omarchy/shell.json"))); menu?.evaluateGuards?.(); } catch {} };
  window.syncBarHidden = async () => { try { document.body.classList.toggle("nobar", (await out("omarchy-toggle-enabled bar-off && echo 1 || echo 0")).trim() === "1"); size(); menu?.evaluateGuards?.(); } catch {} };
  applyShellConfig(cfg); window.syncBarHidden();

  // ?bt=fake: a made-up device in place of the browser's chooser, for the test.
  const fakeBt = q.get("bt") === "fake" ? { id: "fake-hr", name: "Heart Sensor", rssi: -50, services: [{ uuid: 0x180d, characteristics: [{ uuid: 0x2a38, properties: ["read"], value: new Uint8Array([1]) }] }] } : null;
  bt = window.bt = createBluetooth({ el: $("bt"), host: { vm, unkernel: () => import("/vendor/unkernel/web.mjs"), sh: (cmd, ms) => out(cmd, ms), toast, fake: fakeBt, restoreFocus: () => { const k = focused(); if (k) tiler.focusKey(k); }, takeFocus: () => wl.input.blur() } });
  picker = window.picker = createPicker({ el: $("picker"), host: { sh: (cmd) => out(cmd, 120000), bytes: async (path) => (await readFiles([path]))[path], detach, toast, restoreFocus: () => { const k = focused(); if (k) tiler.focusKey(k); }, takeFocus: () => wl.input.blur() } });
  // Reset This Machine: the page's one row in Omarchy's menu, under System, added to Omarchy's own list as its extension file would.
  const withReset = (text) => { const i = String(text || "").lastIndexOf("}"); return i < 0 || !keep ? text : text.slice(0, i).replace(/,?\s*$/, "") + ',\n  "system.reset": {"icon":"\u{f0453}","label":"Reset This Machine","description":"Delete what this browser stored","aliases":["reset","wipe"],"action":"unomarchy-reset"}\n}'; };
  menu = window.menu = createMenu({ el: $("menu"), model, sources: { defaults: withReset(file("menu")), user: file("user") || "", catalog: parseJson(file("catalog")), strings },
    host: { textSize: textPx, sh: (cmd) => out(cmd, 120000), detach: run, launchApp, apps: async () => apps, iconUrl: (n) => icons[n] || "",
      summon: (id, payload) => { if (shellCall(["shell", "summon", id, typeof payload === "string" ? payload : JSON.stringify(payload || {})]) === 1) notInFast(id); return true; }, restoreFocus: () => { const k = focused(); if (k) tiler.focusKey(k); }, takeFocus: () => wl.input.blur(), altHeld: (e) => (metaSuper ? e.altKey : e.metaKey) } });
  async function refreshSources() { try { const r = await readFiles([F.menu, F.user, F.colors]); applyColors(utf8(r[F.colors])); menu.loadSources({ defaults: withReset(utf8(r[F.menu])), user: utf8(r[F.user]) }); } catch (e) { console.warn("refresh", e); } }
  window.refreshSources = refreshSources;
  $("logo").onclick = () => menu.toggle({ menu: "root" });

  // ---- notifications: shown by the page, in the theme ----
  const notes = new Map();
  // Do not disturb, as in Omarchy: a notification is still kept in the history, only not shown (a critical one is).
  let dnd = store.get("dnd", "0") === "1"; const noteHistory = window.noteHistory = [];
  // The indicators left of the clock, as Omarchy's bar has them: shown only while their state is on.
  // Passwordless sudo: Omarchy's own check and Omarchy's own switch (omarchy-sudo-passwordless), with its own words when the switch fails.
  let sudoOpen = false; const refreshSudo = window.refreshSudo = () => out("omarchy-sudo-passwordless --active >/dev/null 2>&1 && echo yes || echo no").then((o) => { sudoOpen = o.trim() === "yes"; drawDnd(); }, () => {});
  // Disabling passwordless sudo. On an installed Omarchy the grant is Omarchy's own rule and the account has the password chosen
  // at install. Here the grant is the image's (/etc/sudoers.d/kw-user) and the account has no password at all, so the switch
  // first asks the visitor for one (twice), sets it, then takes Omarchy's grant away with Omarchy's own command and the image's
  // with it, leaving the usual "wheel may sudo with its password". What the page itself still needs as root (starting Bluetooth, installing BlueZ) is kept as exact commands, the way
  // Omarchy's own sudoers rules are written. The page needs root at each start (ROOT_BACK), so this lasts until the page is reloaded; the password stays.
  const SUDO_OFF = String.raw`set -e
pw=$(cat)
if [ -n "$pw" ]; then printf 'user:%s\n' "$pw" | chpasswd; fi
passwd -S user | grep -q '^user P' || { echo no-password; exit 4; }
f=$(mktemp /etc/sudoers.d/.unomarchy.XXXXXX)
echo '%wheel ALL=(ALL:ALL) ALL' > "$f"
echo 'user ALL=(root) NOPASSWD: /usr/bin/mkdir -p /run/dbus, /usr/bin/dbus-uuidgen --ensure, /usr/bin/dbus-daemon --system --fork, /usr/bin/setsid -f /usr/lib/bluetooth/bluetoothd -n, /usr/bin/pacman -Sy --noconfirm --needed bluez bluez-utils' >> "$f"
chmod 0440 "$f"; visudo -cf "$f" >/dev/null; mv -fT "$f" /etc/sudoers.d/unomarchy-page
mkdir -p /var/lib/unomarchy; [ ! -e /etc/sudoers.d/kw-user ] || mv -f /etc/sudoers.d/kw-user /var/lib/unomarchy/kw-user.off
echo done`;
  const disableSudo = async () => {
    const fail = () => notify({ id: "sudo-indicator", summary: tr("bar.passwordlessSudoDisableFailed", "Could not disable passwordless sudo"), body: tr("bar.passwordlessSudoDisableFailedBody", "Check the sudo configuration and try again."), urgency: 1, timeout: 6000 });
    const hasPassword = (await out("sudo -n passwd -S user 2>/dev/null").catch(() => "")).startsWith("user P");
    const finish = async (pw) => { let r = ""; try { r = await out(`omarchy-sudo-passwordless --disable >/dev/null 2>&1; sudo -n bash -c ${sq(SUDO_OFF)} <<'UNOMARCHY_PW'\n${pw}\nUNOMARCHY_PW\nsudo -k; sudo -n true 2>/dev/null && echo still || echo off`, 60000); } catch {}
      if (!/off\s*$/.test(r)) fail(); else notify({ id: "sudo-indicator", glyph: "\u{f07f5}", summary: "Passwordless sudo is disabled", body: "Sudo asks for your password now, until the page is reloaded.", timeout: 7000 }); refreshSudo(); };
    if (hasPassword) return finish("");
    // A password is asked for out of the blue, so the prompt says why, where it goes and how long it lasts.
    const WHY = "Sudo here needs no password because this machine's account has none. To turn that off, the account first needs a password: choose one now.\n\nIt is set inside the Linux machine in this browser tab and is not sent anywhere. Reloading the page starts the machine afresh, without it. Escape cancels.";
    const ask = (placeholder, onSubmit) => list.open({ id: "sudo-password", title: "Password", ask: true, mask: true, items: [], placeholder, onSubmit, note: WHY });
    ask("New password for sudo...", (first) => { if (!first) return; if (/[\n\r]/.test(first)) return "stay";
      ask("Repeat the password...", (second) => { if (second !== first) { notify({ id: "sudo-indicator", summary: "The passwords differ", body: "Nothing was changed. Try again.", timeout: 5000 }); return; } finish(first); }); return "stay"; }); };
  // Omarchy's indicators (plugins/bar/indicators), in its order: the ones that are on stay by the clock, the rest wait unseen
  // beside them and show, dimmed, while the pointer is there. Each does here what it does in Omarchy, with the browser's means
  // where Omarchy's needs Hyprland: the recording is the browser's screen capture, night light is a warm tint over the page,
  // and stay awake is the browser's wake lock.
  const marks = { rec: null, night: store.get("night", "0") === "1", wake: null, reminders: 0, reminderTip: "" };
  const stamp = () => { const d = new Date(), z = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}`; };
  const recToggle = async () => { if (marks.rec) return marks.rec.stop();
    // With the sound when the browser gives it, and without when it cannot (NotReadableError: no audio source); a refusal is the visitor's own and says nothing.
    let stream; const want = (audio) => navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: "browser" }, audio, preferCurrentTab: true, selfBrowserSurface: "include" });   // this tab is the desktop
    try { stream = await want(true); } catch (e) { if (e?.name === "NotAllowedError") return; try { stream = await want(false); } catch (e2) { if (e2?.name !== "NotAllowedError") toast("This browser cannot record the screen."); return; } }
    const chunks = [], r = new MediaRecorder(stream); r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    r.onstop = () => { stream.getTracks().forEach((t) => t.stop()); marks.rec = null; drawDnd(); if (!chunks.length) return; const a = document.createElement("a"), name = `screenrecording-${stamp()}.webm`; a.href = URL.createObjectURL(new Blob(chunks, { type: r.mimeType || "video/webm" })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      notify({ id: "screenrecording", glyph: "\u{f0ec2}", summary: "Screen recording saved", body: `${name}, in your browser's downloads`, timeout: 6000 }); };
    stream.getVideoTracks()[0]?.addEventListener("ended", () => { if (r.state !== "inactive") r.stop(); }); r.start(1000); marks.rec = r; drawDnd(); };
  const setNight = (on) => { marks.night = !!on; store.set("night", on ? "1" : "0"); $("night").style.display = on ? "block" : "none"; drawDnd(); }; $("night").style.display = marks.night ? "block" : "none";
  // A screenshot is the wallpaper and the windows of this workspace, drawn together (the bar and dock are the page's own and stay out).
  // It lands in ~/Pictures and on both clipboards, as Omarchy's does.
  const compose = async () => { const c = document.createElement("canvas"), k = devicePixelRatio || 1, r0 = desk.getBoundingClientRect(); c.width = Math.round(innerWidth * k); c.height = Math.round(innerHeight * k); const g = c.getContext("2d"); g.scale(k, k);
      const bg = /url\("([^"]+)"\)/.exec(getComputedStyle(document.body).backgroundImage)?.[1]; if (bg) { try { const im = new Image(); im.src = bg; await im.decode(); const s = Math.max(innerWidth / im.width, innerHeight / im.height); g.drawImage(im, (innerWidth - im.width * s) / 2, (innerHeight - im.height * s) / 2, im.width * s, im.height * s); } catch {} }
      else { g.fillStyle = getComputedStyle(document.body).backgroundColor; g.fillRect(0, 0, innerWidth, innerHeight); }
      for (const cv of desk.querySelectorAll("canvas")) { const r = cv.getBoundingClientRect(); if (r.width && r.height && getComputedStyle(cv).visibility !== "hidden" && r.right > r0.left && r.left < r0.right) { if (cv._crop) { const q = pixelScale(); g.drawImage(cv, 0, 0, cv._box.w * q, cv._box.h * q, r.left, r.top, cv._box.w, cv._box.h); } else g.drawImage(cv, r.left, r.top, r.width, r.height); } }
      return c; };
  const shot = async () => { try { const c = await compose();
      const blob = await new Promise((ok) => c.toBlob(ok, "image/png")), name = `screenshot-${stamp()}.png`, path = `$HOME/Pictures/${name}`;
      await vm.exec("bash", ["-c", ENV + `mkdir -p "$HOME/Pictures"; cat > "${path}"; wl-copy --type image/png < "${path}" 2>/dev/null &`], { input: new Uint8Array(await blob.arrayBuffer()) });
      try { await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]); } catch {}
      notify({ id: "screenshot", glyph: "\u{f0100}", summary: "Screenshot saved", body: `~/Pictures/${name}, and copied`, timeout: 5000 }); window.lastShot = name;
    } catch (e) { console.warn("screenshot", e); toast("The screenshot could not be taken."); } };
  // A region of the screen, picked by dragging (slurp's part), and that region as a PNG in the machine (grim's part):
  // Omarchy's text and QR capture run unchanged on these two.
  const region = () => new Promise((done) => { const v = document.createElement("div"), box = document.createElement("div"); v.style.cssText = "position:fixed;inset:0;z-index:200;cursor:crosshair;background:rgba(0,0,0,.25)"; box.style.cssText = "position:absolute;border:1px solid var(--accent);background:color-mix(in srgb, var(--accent) 18%, transparent);display:none";
    v.append(box); document.body.append(v); v.id = "region"; let x0 = 0, y0 = 0, on = false; const end = (r) => { removeEventListener("keydown", key, true); v.remove(); done(r); }, key = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); end(""); } };
    const rect = (e) => ({ x: Math.min(x0, e.clientX), y: Math.min(y0, e.clientY), w: Math.abs(e.clientX - x0), h: Math.abs(e.clientY - y0) });
    v.onpointerdown = (e) => { on = true; x0 = e.clientX; y0 = e.clientY; v.setPointerCapture(e.pointerId); }; v.onpointermove = (e) => { if (!on) return; const r = rect(e); box.style.display = "block"; box.style.left = r.x + "px"; box.style.top = r.y + "px"; box.style.width = r.w + "px"; box.style.height = r.h + "px"; };
    v.onpointerup = (e) => { if (!on) return; const r = rect(e); end(r.w > 3 && r.h > 3 ? `${r.x},${r.y} ${r.w}x${r.h}` : ""); }; addEventListener("keydown", key, true); });
  const grab = async (geom, path) => { const m = /^(-?\d+),(-?\d+) (\d+)x(\d+)$/.exec(geom || ""), c = await compose(), k = c.width / innerWidth, [x, y, w, h] = m ? m.slice(1).map(Number) : [0, 0, innerWidth, innerHeight];
    const o = document.createElement("canvas"); o.width = Math.max(1, Math.round(w * k)); o.height = Math.max(1, Math.round(h * k)); o.getContext("2d").drawImage(c, x * k, y * k, w * k, h * k, 0, 0, o.width, o.height);
    const blob = await new Promise((ok) => o.toBlob(ok, "image/png")); await vm.exec("bash", ["-c", `cat > ${sq(path)}`], { input: new Uint8Array(await blob.arrayBuffer()) }); };
  window.capture9 = { region, grab };
  // The colour picker is the browser's own eyedropper; the colour goes to both clipboards as #rrggbb, as hyprpicker -a does.
  const pick = async () => { if (!window.EyeDropper) return toast("This browser has no colour picker."); try { const { sRGBHex } = await new EyeDropper().open(); try { await navigator.clipboard.writeText(sRGBHex); } catch {} out(`printf %s ${sq(sRGBHex)} | wl-copy 2>/dev/null`).catch(() => {}); notify({ id: "colour", glyph: "\u{f0266}", summary: sRGBHex, body: "Copied", timeout: 4000 }); } catch (e) { if (e?.name !== "AbortError") toast("The colour picker needs a click first: pick it from the menu again."); } };
  const zone = async () => { try { const z = (await out("readlink /etc/localtime")).trim().replace(/^.*zoneinfo\//, ""); if (z) { clockZone = z === browserZone ? "" : z; store.set("zone", clockZone); tick(); } } catch {} };
  // The lock screen and the screensaver (fast-lock.mjs). The password is checked by the machine: sudo's own check where sudo
  // asks for one, and PAM's unix_chkpwd where sudo is open; a user with no password at all (passwd -S says L or NP) has nothing to check.
  const CHECK = `read -r pw; if sudo -n true 2>/dev/null; then printf '%s\\0' "$pw" | sudo -n unix_chkpwd "$(id -un)" nullok 2>/dev/null && echo ok; else printf '%s\\n' "$pw" | sudo -S -k -p '' true 2>/dev/null && echo ok; fi`;
  const locker = window.locker = createLock({ host: { t: tr, store, wallpaper: () => document.body.style.backgroundImage,
    hasPassword: async () => (await out(`sudo -n true 2>/dev/null && sudo -n passwd -S "$(id -un)" | awk '{print $2}' || echo P`)).trim() === "P",
    checkPassword: async (pw) => /ok/.test(str((await vm.exec("bash", ["-c", ENV + CHECK], { input: new TextEncoder().encode(pw.replace(/\n/g, "") + "\n"), signal: AbortSignal.timeout(20000) })).stdout)),
    logo: () => out("cat ~/.config/omarchy/branding/screensaver.txt 2>/dev/null || cat /usr/share/omarchy/logo.txt"), saverOff: async () => (await out("omarchy-toggle-enabled screensaver-off && echo 1 || echo 0")).trim() === "1",
    idle: () => (q.get("idle") === "0" ? { screensaver: 0, lock: 0 } : { screensaver: +cfg.idle?.screensaver || 0, lock: +cfg.idle?.lock || 0 }),   // ?idle=0: never on its own (the tests)
    awake: async () => !!marks.wake || !!window.audio9?.playing || !!marks.rec || (await out("[ -f ~/.local/state/omarchy/indicators/stay-awake ] && echo 1 || echo 0")).trim() === "1" } });
  window.unomarchy = { record: () => recToggle(), recording: () => !!marks.rec, night: (on) => { setNight(on); menu?.evaluateGuards?.(); }, nightOn: () => marks.night, shot, pick, zone, lock: () => locker.lock(), screensaver: (force) => locker.screensaver(force),
    // Start again from the image: the stored disk is deleted at the next start (the running machine holds it until then).
    reset: () => setTimeout(() => { if (!confirm("Delete this machine as stored in this browser (files, settings, installed software) and start again from a clean one?")) return; store.set("wipe", "1"); window.leaving = true; location.reload(); }, 50) };
  const wakeToggle = async () => { if (marks.wake) { const w = marks.wake; marks.wake = null; try { await w.release(); } catch {} return drawDnd(); }
    try { marks.wake = await navigator.wakeLock.request("screen"); } catch { return toast("This browser cannot keep the screen awake."); } drawDnd(); };
  document.addEventListener("visibilitychange", async () => { if (marks.wake && document.visibilityState === "visible") { try { marks.wake = await navigator.wakeLock.request("screen"); } catch {} } });
  const refreshReminder = window.refreshReminder = () => out("omarchy-reminder show --json 2>/dev/null").then((t) => { const d = parseJson(t) || {}; marks.reminders = +d.count || 0; marks.reminderTip = String(d.tooltip || ""); drawDnd(); }, () => {});
  setTimeout(refreshReminder, 5000); setInterval(refreshReminder, 30000);
  const drawDnd = () => { const box = $("indc"), off = document.createElement("span"), on = document.createElement("span"); off.className = "off"; on.className = "lit";
    const add = (active, glyph, title, fn, o = {}) => { if (!active && o.activeOnly) return; const x = document.createElement("button"); x.textContent = glyph; x.className = (o.urgent ? "urgent" : "") + (o.font ? " omf" : ""); window.pops?.hint(x, title); x.onclick = fn; (active ? on : off).append(x); };
    add(!!marks.rec, "\u{f0ec2}", marks.rec ? tr("bar.stopRecording", "Stop recording") : tr("bar.screenRecording", "Screen Recording"), recToggle);
    add(marks.reminders > 0, "\u{f088c}", () => marks.reminderTip || "Set Reminder", () => { if (marks.reminders > 0) detach("omarchy-reminder show"); else detach("omarchy-reminder -i"); setTimeout(refreshReminder, 1500); setTimeout(refreshReminder, 20000); });
    add(marks.night, "\u{f050e}", marks.night ? tr("bar.dayLight", "Day Light") : tr("bar.nightLight", "Night Light"), () => setNight(!marks.night));
    add(dnd, "\u{f009b}", dnd ? tr("bar.allowNotifications", "Allow Notifications") : tr("bar.silenceNotifications", "Silence Notifications"), () => window.notes9.setDnd(!dnd));
    add(!!marks.wake, "\u{ef59}", marks.wake ? tr("bar.allowIdleLock", "Allow Idle Lock & Screensaver") : tr("bar.stayAwake", "Stay Awake"), wakeToggle);
    add(sudoOpen, "\u{f07f5}", tr("bar.disablePasswordlessSudo", "Disable Passwordless Sudo"), () => disableSudo(), { activeOnly: true, urgent: true });
    box.replaceChildren(off, on); };
  // The dimmed ones stay a moment after the pointer leaves, as in Omarchy, so moving between icons does not flicker them.
  { const box = $("indc"); let t = 0; box.addEventListener("pointerenter", () => { clearTimeout(t); box.classList.add("hold"); }); box.addEventListener("pointerleave", () => { clearTimeout(t); t = setTimeout(() => box.classList.remove("hold"), 350); }); }
  setTimeout(refreshSudo, 4000);
  // The tray, as Omarchy's bar draws it: the items wait in a drawer behind a chevron and come out while the pointer is on it.
  // Pinned icons stay in the bar beside the drawer, hidden ones never show, and the chevron opens "Tray icons", where each is
  // pinned or hidden (Tray.qml). Omarchy keeps the two lists in shell.json; here they are kept by the browser, by the item's id.
  const trayIcons = {}, trayList = (k) => { try { const v = JSON.parse(store.get(k, "[]")); return Array.isArray(v) ? v : []; } catch { return []; } };
  const tray = window.tray9 = { items: [], pinned: trayList("trayPinned"), hidden: trayList("trayHidden"), icon: (n) => trayIcons[n] || "",
    name: (it) => (it.title || "").trim() || it.id.split("/").pop() || tr("tray.unknown", "Unknown"),
    toggle(kind, id) { const a = kind === "pin" ? this.pinned : this.hidden, b = kind === "pin" ? this.hidden : this.pinned, i = a.indexOf(id); if (i >= 0) a.splice(i, 1); else { a.push(id); const k = b.indexOf(id); if (k >= 0) b.splice(k, 1); }
      store.set("trayPinned", JSON.stringify(this.pinned)); store.set("trayHidden", JSON.stringify(this.hidden)); drawTray(this.items); } };
  // An item's own menu (right click), read from the app and drawn here as Omarchy's bar draws it: a list by the icon, with
  // separators, ticks and greyed rows; a row with rows under it shows them indented. A click goes back to the app as that row's "clicked".
  const trayMenu = async (it, b) => { const m = $("traymenu"); let rows; try { rows = JSON.parse(await out(`unomarchy-tray-menu ${sq(it.name)} ${sq(it.menu)}`, 8000)); } catch { rows = []; } if (!rows.length) return;
    const close = () => { m.style.display = "none"; removeEventListener("pointerdown", away, true); removeEventListener("keydown", esc, true); }, away = (e) => { if (!m.contains(e.target)) close(); }, esc = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } };
    const add = (list, depth) => { for (const r of list) { if (!r.shown) continue; if (r.sep) { m.append(Object.assign(document.createElement("hr"))); continue; }
        const x = document.createElement("button"); x.style.paddingLeft = 12 + depth * 14 + "px"; x.disabled = !r.on; const tick = document.createElement("span"); tick.className = "tk"; tick.textContent = r.toggle && r.state === 1 ? "\u{f00c}" : ""; x.append(tick, r.label || " ");
        if (!r.rows.length) x.onclick = () => { close(); out(`unomarchy-tray-menu ${sq(it.name)} ${sq(it.menu)} click ${+r.id}`, 8000).catch(() => {}); }; else x.classList.add("head");
        m.append(x); if (r.rows.length) add(r.rows, depth + 1); } };
    m.replaceChildren(); add(rows, 0); m.style.display = "block"; const r = b.getBoundingClientRect(), w = m.offsetWidth, hgt = m.offsetHeight, side = document.body.dataset.bar || "top";
    let x = side === "left" ? r.right + 6 : side === "right" ? r.left - w - 6 : r.left + r.width / 2 - w / 2, y = side === "bottom" ? r.top - hgt - 6 : side === "top" ? r.bottom + 6 : r.top;
    m.style.left = Math.max(6, Math.min(innerWidth - w - 6, x)) + "px"; m.style.top = Math.max(6, Math.min(innerHeight - hgt - 6, y)) + "px"; window.trayMenuRows = rows;
    setTimeout(() => { addEventListener("pointerdown", away, true); addEventListener("keydown", esc, true); }, 0); };
  const drawTray = async (items) => { const t = $("tray"); items = items.filter((i) => i.status !== "Passive"); tray.items = window.trayItems = items; if (!items.length) { if (window.pops?.id === "omarchy.tray") pops.close(); return t.replaceChildren(); }
    const want = items.map((i) => i.icon).filter((n) => n && !(n in trayIcons)); if (want.length) { try { Object.assign(trayIcons, Object.fromEntries(want.map((n) => [n, ""])), JSON.parse(await out(`python3 -c ${sq(ICONS_PY)} ${sq(JSON.stringify(want))}`, 60000))); } catch {} }
    const button = (it) => { const b = document.createElement("button"); b.className = "w"; const u = trayIcons[it.icon]; if (u) b.append(Object.assign(document.createElement("img"), { src: u, alt: "" })); else b.textContent = tray.name(it).slice(0, 1).toUpperCase();
      window.pops?.hint(b, tray.name(it)); const call = (m) => out(`gdbus call --session --dest ${sq(it.name)} --object-path ${sq(it.path)} --method org.kde.StatusNotifierItem.${m} 0 0 >/dev/null 2>&1`).catch(() => {});
      b.onclick = () => call(it.menuOnly ? "ContextMenu" : "Activate"); b.oncontextmenu = (e) => { e.preventDefault(); if (it.menu && it.menu !== "/") trayMenu(it, b); else call("ContextMenu"); }; return b; };
    const drawer = document.createElement("span"), pins = document.createElement("span"); drawer.className = "drawer"; pins.className = "pins";
    for (const it of items) { if (tray.hidden.includes(it.id)) continue; (tray.pinned.includes(it.id) ? pins : drawer).append(button(it)); }
    const chev = document.createElement("button"); chev.className = "w chev"; chev.textContent = "\u{f053}"; barButtons["omarchy.tray"] = t; chev.onclick = chev.oncontextmenu = (e) => { e.preventDefault(); pops.toggle("omarchy.tray", t); };
    t.replaceChildren(chev, drawer, pins); if (window.pops?.id === "omarchy.tray") pops.redraw?.(); };
  window.notify9 = (n) => (notify(n), true);
  function notify(n) {
    if (n.tray) return void drawTray(n.tray);
    if (n.open) return void openOutside(String(n.open));
    if (n.close) { notes.get(n.close)?.remove(); notes.delete(n.close); return; } notes.get(n.id)?.remove();
    if (!n.replay && !n.info) { noteHistory.unshift({ summary: n.summary || "", body: String(n.body || "").replace(/<[^>]+>/g, ""), app: n.app || "", at: new Date(), n }); if (noteHistory.length > 100) noteHistory.pop(); }
    if (dnd && n.urgency !== 2 && !n.replay && !n.info) return;
    const el = document.createElement("div"); el.className = "note" + (n.urgency === 2 ? " crit" : "") + (n.info ? " info" : ""); const tx = document.createElement("div"); tx.className = "tx"; const t = document.createElement("b"); t.textContent = n.summary || ""; tx.append(t);
    if (n.glyph || n.image) { const g = document.createElement("div"); g.className = "g"; if (n.glyph) g.textContent = n.glyph; else dataUrls([n.image.replace(/^file:\/\//, "")]).then((r) => { const u = Object.values(r)[0]; if (u) g.append(Object.assign(document.createElement("img"), { src: u, alt: "" })); else g.remove(); }); el.append(g); }
    if (n.body) { const b = document.createElement("div"); b.className = "bd"; b.textContent = String(n.body).replace(/<[^>]+>/g, ""); tx.append(b); } el.append(tx);
    const gone = () => { el.remove(); if (notes.get(n.id) === el) notes.delete(n.id); }; el.onclick = () => { gone(); if (Array.isArray(n.exec) && n.exec.length) detach(n.exec.map(sq).join(" ")); }; if (n.urgency !== 2 && !n.sticky) setTimeout(gone, n.timeout > 0 ? n.timeout : 5000);
    if (Array.isArray(n.actions) && n.actions.length) { const a = document.createElement("div"); a.className = "acts"; for (const act of n.actions) { const b = document.createElement("button"); b.textContent = act.label || act.id || ""; b.onclick = (e) => { e.stopPropagation(); gone(); if (typeof act.run === "function") act.run(); else if (Array.isArray(act.argv)) detach(act.argv.map(sq).join(" ")); }; a.append(b); } tx.append(a); }
    notes.set(n.id, el); $("notes").prepend(el); (window.noteLog ||= []).push(n);
  }
  window.notes9 = { get dnd() { return dnd; }, log: noteHistory,
    dismiss: (all) => { for (const [id, el] of [...notes].reverse()) { el.remove(); notes.delete(id); if (!all) break; } },
    setDnd: (v) => { dnd = !!v; store.set("dnd", dnd ? "1" : "0"); drawDnd(); toast(dnd ? "Notifications are silenced." : "Notifications are allowed."); menu?.evaluateGuards?.(); },
    // Omarchy's history brings the recent cards back to the corner; with none to show it says so in a small card.
    history: () => { const recent = noteHistory.slice(0, 6).reverse(); if (!recent.length) return notify({ id: "history-none", info: true, glyph: "\u{f009a}", summary: tr("notifications.noneRecent", "No recent notifications"), timeout: 3000 });
      for (const h of recent) notify({ ...h.n, replay: true, timeout: 8000, sticky: false, urgency: h.n.urgency === 2 ? 1 : h.n.urgency }); } };
  drawDnd();

  // ---- copy and paste, as Omarchy's clipboard.lua does it: the chord the focused app knows ----
  const isTerminal = () => /^(foot|kitty|alacritty|ghostty)|term/i.test(tiler.windows().find((w) => w.focused)?.appId || "");
  function chord(code, key, shift) { const el = document.activeElement; if (!el || !desk.contains(el)) return;
    const k = (type, key, code, m) => el.dispatchEvent(new KeyboardEvent(type, { key, code, bubbles: true, cancelable: true, ctrlKey: !!m.c, shiftKey: !!m.s }));
    k("keydown", "Control", "ControlLeft", { c: 1 }); if (shift) k("keydown", "Shift", "ShiftLeft", { c: 1, s: 1 });
    k("keydown", shift ? key.toUpperCase() : key, code, { c: 1, s: shift }); k("keyup", shift ? key.toUpperCase() : key, code, { c: 1, s: shift });
    if (shift) k("keyup", "Shift", "ShiftLeft", { c: 1 }); k("keyup", "Control", "ControlLeft", {}); }
  async function pasteText(text) { window.clips && text && (window.clips.includes(text) || window.clips.unshift(text)); const el = document.activeElement; if (!text || !el || !desk.contains(el)) return; const dt = new DataTransfer(); dt.setData("text/plain", text);
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); await new Promise((r) => setTimeout(r, 120)); chord("KeyV", "v", isTerminal()); }
  async function universal(which) {
    if (which === "C") return chord("KeyC", "c", isTerminal());
    try { await pasteText(await navigator.clipboard.readText()); } catch { toast("The browser did not allow reading the clipboard. Cmd+V or Ctrl+V pastes without asking."); } }
  window.pasteText = pasteText;
  let ownPaste = false;
  addEventListener("paste", (e) => { if (ownPaste || !e.isTrusted || e.target?.closest?.(".native-web")) return; const text = e.clipboardData?.getData("text/plain") || "";
    if (picker.opened || bt.opened) { e.preventDefault(); e.stopImmediatePropagation(); return; }   // a paste means nothing to these two
    if (list.opened) { e.preventDefault(); e.stopImmediatePropagation(); return list.paste(text); }
    if (menu.opened || grid.opened) { e.preventDefault(); e.stopImmediatePropagation(); return (menu.opened ? menu : grid).paste(text); } if (!desk.contains(document.activeElement)) return;
    e.preventDefault(); e.stopImmediatePropagation(); ownPaste = true; pasteText(text).finally(() => (ownPaste = false)); }, true);

  // ---- Omarchy's key bindings, from its own files: what each one does here ----
  const bindings = window.bindings = [...BINDS.flatMap((b) => parseBindings(file("b:" + b), b + ".lua")), ...workspaceBindings()];
  const dirs = { left: "l", right: "r", up: "u", above: "u", down: "d", below: "d" };
  const str1 = (rest, key) => new RegExp(`\\b${key}\\s*=\\s*"((?:[^"\\\\]|\\\\.)*)"`).exec(rest)?.[1];
  function actionFor(b) {
    const d = b.desc, r = b.rest || ""; let m;
    if (b.n && d.startsWith("Switch to workspace")) return () => tiler.go(b.n);
    if (b.n && d.startsWith("Move window silently")) return () => tiler.moveTo(b.n, false);
    if (b.n && d.startsWith("Move window to workspace")) return () => tiler.moveTo(b.n, true);
    if ((m = /^Focus on (left|right|above|below) window$/.exec(d))) return () => tiler.focusDir(dirs[m[1]]);
    if ((m = /^Swap window (?:to the )?(left|right|up|down)$/.exec(d))) return () => tiler.swapDir(dirs[m[1]]);
    if ((m = /window\.resize\(\{\s*x\s*=\s*(-?\d+)\s*,\s*y\s*=\s*(-?\d+)\s*,\s*relative\s*=\s*true/.exec(r))) { const x = +m[1], y = +m[2]; return () => tiler.resize(x, y); }   // the amounts are the bindings file's own
    const wm = { "Close window": () => tiler.close(), "Close all windows": () => tiler.closeAll(), "Toggle window split": () => tiler.toggleSplit(), "Toggle window floating/tiling": () => tiler.toggleFloating(),
      "Full screen": () => tiler.fullscreen("fullscreen"), "Full width": () => tiler.fullscreen("maximized"), "Tiled full screen": () => tiler.fullscreen("maximized"), "Next workspace": () => tiler.goRelative(1), "Previous workspace": () => tiler.goRelative(-1),
      "Former workspace": () => tiler.goPrevious(), "Focus on next window": () => tiler.cycle(1), "Focus on previous window": () => tiler.cycle(-1), "Terminal": terminal,
      "Universal copy": () => universal("C"), "Universal paste": () => universal("V"), "Universal cut": () => chord("KeyX", "x", false), "Select all": () => chord("KeyA", "a", false) }[d];
    if (wm) return wm;
    // The rest by what the binding's own third argument says (default/hypr/helpers.lua, command_from).
    let v;
    if ((v = str1(r, "menu"))) return () => menu.toggle({ menu: v });
    if ((v = str1(r, "ipc"))) { const i = v.lastIndexOf("."), args = [v.slice(0, i), v.slice(i + 1)]; return () => { if (shellCall(args) === 1) notInFast(d); }; }
    if ((v = str1(r, "panel"))) return () => shellCall(["shell", "toggle", v]);   // a panel this page has opens; for the others shellCall says so
    if ((v = str1(r, "omarchy"))) return () => v === "browser" && webBrowser?.preferred === "web"
      ? webBrowser.open() : detach("omarchy-launch-" + v);
    if ((v = str1(r, "tui"))) return () => detach(`omarchy-launch-${/focus\s*=\s*true/.test(r) ? "or-focus-" : ""}tui ${sq(v)}`);
    if ((v = str1(r, "launch"))) { const f = str1(r, "focus"); return () => detach(f ? `omarchy-launch-or-focus ${sq(f)} ${sq("uwsm-app -- " + v)}` : `uwsm-app -- ${v}`); }
    if ((v = str1(r, "webapp"))) return () => detach(`omarchy-launch-webapp ${sq(v)}`);
    if ((m = /^"((?:[^"\\]|\\.)*)"/.exec(r))) { const cmd = m[1].replace(/\\(.)/g, "$1"); return () => detach(cmd); }
    return null;
  }
  for (const b of bindings) b.run = actionFor(b);
  const menuToggles = bindings.filter((b) => /\bmenu\s*=|omarchy\.dock\.apps/.test(b.rest || ""));
  addEventListener("keydown", (e) => {
    if (e.target?.closest?.(".web-picker")) return;
    if (picker.opened) { e.preventDefault(); e.stopImmediatePropagation(); picker.key(e); return; }
    if (bt.opened && !(e.altKey || e.metaKey)) { e.preventDefault(); e.stopImmediatePropagation(); bt.key(e); return; }
    if (pops.opened && !(e.altKey || e.metaKey) && e.target?.tagName !== "INPUT") { e.preventDefault(); e.stopImmediatePropagation(); pops.key(e); return; }
    if (list.opened && !(e.altKey || e.metaKey)) { e.preventDefault(); e.stopImmediatePropagation(); list.key(e); return; }
    if (menu.opened || grid.opened) { e.preventDefault(); e.stopImmediatePropagation(); const t = menuToggles.find((b) => matches(b, e, metaSuper)); if (t) { if (!e.repeat) { if (grid.opened && !/dock\.apps/.test(t.rest)) grid.close(); t.run(); } } else (menu.opened ? menu : grid).key(e); return; }
    if (e.target?.closest?.(".native-web") && !e.altKey && !(metaSuper && e.metaKey)) return;
    if (e.metaKey && !e.altKey && !e.ctrlKey && !metaSuper && (e.code === "KeyV" || e.code === "KeyC" || e.code === "KeyX" || e.code === "KeyA")) { e.stopImmediatePropagation();
      if (e.code !== "KeyV") { e.preventDefault(); if (!e.repeat) e.code === "KeyC" ? universal("C") : chord(e.code, e.code.slice(3).toLowerCase(), false); } return; }
    let best = null, score = 0; for (const b of bindings) { if (!b.run) continue; const s = matches(b, e, metaSuper); if (s > score) { best = b; score = s; } }
    if (best) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat || /Focus|Expand|Shrink|workspace/.test(best.desc)) best.run(); }
  }, true);
  addEventListener("keyup", (e) => { if (grid.opened || picker.opened || bt.opened || list.opened) e.stopImmediatePropagation(); if (menu.opened) { e.stopImmediatePropagation(); menu.keyup(e); } }, true);

  try { await started; } catch (e) { return fail("Omarchy did not start", String(e?.message || e)); }
  trail.at("desktop ready"); if (trail.text) setTimeout(() => window.notify9?.({ id: "last-stop", summary: "The last visit stopped by itself", body: trail.text.replace(/^[^:]*: /, "") + " If this keeps happening, this is what to report.", urgency: 1, timeout: 0 }), 1500);
  if (relay) setTimeout(() => sh("curl -s -m 6 -o /dev/null http://1.1.1.1/; true").catch(() => {}), 2500);   // one connection, so the bar learns at once whether the relay answers
  clearTimeout(slow); mark.ready = window.readyMs = Math.round(performance.now() - t0); track("desktop_ready", { seconds: Math.round(window.readyMs / 100) / 10, kept: kept ? 1 : 0 }); document.body.classList.add("ready"); clearInterval(arriving);
  setTimeout(moreFonts, 400);
  $("st").textContent = `ready in ${(mark.ready / 1000).toFixed(1)} s`; setTimeout(() => ($("st").textContent = ""), 8000);
  menu.evaluateGuards();
  if (earlyWeb) {
    await earlyWeb;
    webBrowser?.linuxReady();
  } else if (["1", "open"].includes(nativeMode)) await loadWeb();
  void scheduleBrowser(); loadApps().catch((e) => console.warn("apps", e)); fontsRead.then(() => {});
  // Omarchy's current theme and wallpaper, on the page: at start, when a script tells Hyprland or the shell
  // to reload, and (as a backstop for anything that tells nobody) when the names on disk change.
  let themeKey = "", wallUrl = "", iconTimer;
  const refreshTheme = serialized(async () => {
    const key = (await out("cat ~/.local/state/omarchy/current/theme.name 2>/dev/null; readlink -f ~/.local/state/omarchy/current/background; stat -c %Y ~/.local/state/omarchy/current/theme/colors.toml 2>/dev/null")).trim();
    if (key === themeKey) return;
    if (themeKey) {
      const r = await readFiles([F.colors]);
      applyColors(utf8(r[F.colors]));
      mark.themes = (mark.themes || 0) + 1;
      clearTimeout(iconTimer);
      iconTimer = setTimeout(() => readIcons(), 3000);
    }
    if (q.get("wallpaper") !== "0") {
      const cmd = 'f=$(readlink -f ~/.local/state/omarchy/current/background); [ -f "$f" ] && [ $(stat -c %s "$f") -lt 30000000 ] && cat "$f"';
      const { stdout } = await logged(cmd, vm.exec("bash", ["-c", ENV + cmd], {
        encoding: "buffer", maxBuffer: 30000000, signal: AbortSignal.timeout(120000)
      }));
      if (stdout.byteLength) {
        const url = URL.createObjectURL(new Blob([stdout]));
        document.body.style.backgroundImage = `url(${url})`;
        if (wallUrl) URL.revokeObjectURL(wallUrl);
        wallUrl = url;
        mark.wallpaper = Math.round(performance.now() - t0);
      }
    }
    themeKey = key;
  });
  window.refreshTheme = () => refreshTheme().catch(e => console.warn("theme", e));
  window.refreshTheme();
  const refreshVisible = () => { if (!document.hidden) window.refreshTheme(); };
  document.addEventListener("visibilitychange", refreshVisible);
  setInterval(refreshVisible, 30000);
  if (q.get("app") === "foot") await terminal();
}
main().catch((e) => fail("Something went wrong", String(e?.stack || e)));
