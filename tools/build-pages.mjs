// Writes the site's content pages (keybindings, themes, ways to try Omarchy, how it works), the
// sitemap and llms.txt into site/, the theme pictures into site/assets/themes/, and the FAQ and
// structured data into site/home.html between its `seo:` markers (the rest of home.html is hand-edited).
// The keybindings and themes are read from the Omarchy packages the image runs (versions from
// arch.packages.txt, which an image build writes), so they match what a visitor gets. The other
// pages are written here by hand: their facts come from README.md and docs/, and change with them.
//
//   node tools/build-pages.mjs
//
// Needs curl and network access to pkgs.omarchy.org (packages are cached in .cache/omarchy-pkg/),
// `tar` with zstd (bsdtar on a Mac has it) and, for the theme pictures, `sips` (Mac) or ImageMagick's
// `magick`. A picture is remade when Omarchy's preview is newer than it. Pages and pictures of themes
// Omarchy no longer ships are deleted. Anything the parser cannot read stops the build.
import { ORIGIN, page, esc, copy } from "./guide-layout.mjs";
import { coursePages, writeCatalog } from "./course-pages.mjs";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = join(ROOT, "site");

const CACHE = join(ROOT, ".cache", "omarchy-pkg");

// ── Omarchy, as the image has it ────────────────────────────────────────────────────────────────
if (!existsSync(join(ROOT, "arch.packages.txt"))) throw new Error("no arch.packages.txt: it is written by an image build (image/build-arch.sh) and names the Omarchy version the pages describe");
const pkgs = Object.fromEntries(readFileSync(join(ROOT, "arch.packages.txt"), "utf8").split("\n").filter(Boolean).map((l) => l.split("\t")));
const PKG = pkgs.omarchy, PKG_SETTINGS = pkgs["omarchy-settings"];
if (!PKG || !PKG_SETTINGS) throw new Error("arch.packages.txt names no omarchy / omarchy-settings version");
function pkg(name, version) {
  const dir = join(CACHE, `${name}-${version}`);
  if (existsSync(join(dir, ".done"))) return dir;
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const file = join(dir, "pkg.tar.zst");
  const from = `https://pkgs.omarchy.org/stable/aarch64/${name}-${version}-aarch64.pkg.tar.zst`;
  try { execFileSync("curl", ["-sSfL", "--connect-timeout", "20", "--max-time", "600", "-o", file, from], { stdio: ["ignore", "ignore", "pipe"] }); }
  catch (e) { throw new Error(`could not download ${name} ${version} (the version arch.packages.txt names) from ${from}: ${String(e.stderr || e.message).trim()}`); }
  execFileSync("tar", ["-xf", file, "-C", dir]);
  writeFileSync(join(dir, ".done"), "");
  return dir;
}
// Shown without the package release ("4.6.1", not "4.6.1-1").
const VERSION = PKG.replace(/-\d+$/, ""), SETTINGS = PKG_SETTINGS.replace(/-\d+$/, "");
const OMARCHY = join(pkg("omarchy", PKG), "usr/share/omarchy");
const BINDINGS = join(pkg("omarchy-settings", PKG_SETTINGS), "usr/share/omarchy/default/hypr/bindings");

const START = `<a class="cta" href="/desktop">Start Omarchy in this tab ❯</a>`;
const pages = new Map();
const add = (path, p) => pages.set(path, page(path, p));

// ── Keybindings ─────────────────────────────────────────────────────────────────────────────────
// One row per o.bind / o.bind_toggle / o.bind_hold call with a description (the lid switches have
// none and are left out); a key and description seen twice in a file is listed once. A call whose keys
// or description the parser cannot read stops the build rather than vanishing from the page.
const KEYNAME = { SLASH: "/", PERIOD: ".", COMMA: ",", MINUS: "-", EQUAL: "=", SEMICOLON: ";", APOSTROPHE: "'", GRAVE: "`", BACKSLASH: "\\" };
function luaString(expr, vars) {
  let out = "";
  for (const part of expr.split(/\s*\.\.\s*/)) {
    let m;
    if ((m = /^"([^"]*)"$/.exec(part))) out += m[1];
    else if ((m = /^keyboard\.key\("(\w+)"\)$/.exec(part))) out += KEYNAME[m[1]] ?? m[1];
    else if (part in vars) out += vars[part];
    else return null;
  }
  return out;
}
// Keys Omarchy names by their X keycode, so they mean the same key on every layout.
const CODE = { 20: "-", 21: "=", 34: "[", 35: "]", 49: "`", 201: "Copilot" };
const PRETTY = { mouse_down: "Scroll down", mouse_up: "Scroll up", "mouse:272": "Left button drag", "mouse:273": "Right button drag", RETURN: "Return", SPACE: "Space", ESCAPE: "Esc", DELETE: "Delete", BACKSPACE: "Backspace", TAB: "Tab", PRINT: "Print", LEFT: "←", RIGHT: "→", UP: "↑", DOWN: "↓" };
function codeKey(c) {
  if (/…/.test(c)) return c; // a numbered loop's keys, "1…0"
  if (!(c in CODE)) throw new Error(`key binding uses code:${c}, which build-pages.mjs does not name yet: add it to CODE`);
  return CODE[c];
}
function keys(k) {
  return k.split(/\s*\+\s*/).map((x) => (x.startsWith("code:") ? codeKey(x.slice(5)) : x.startsWith("XF86") ? x.replace(/^XF86/, "") : PRETTY[x] ?? x)).map((x) => `<kbd>${esc(x)}</kbd>`).join("");
}
// regions/global.lua is the hotkeys applications.lua loads for every region but China (regions/cn.lua).
// Not listed: dictation.lua (bound only once a dictation backend is installed) and jis.lua (Japanese
// keyboards only).
const GROUPS = [["tiling.lua", "Windows, tiling and workspaces"], ["applications.lua", "Apps"], ["regions/global.lua", "Web apps and services"], ["utilities.lua", "Menus, screenshots and system"], ["media.lua", "Media, volume and brightness"], ["clipboard.lua", "Clipboard"], ["input-method.lua", "Input method"]];
let bindCount = 0;
const bindSections = GROUPS.map(([file, heading]) => {
  if (!existsSync(join(BINDINGS, file))) throw new Error(`omarchy-settings ${SETTINGS} has no bindings/${file}: update GROUPS`);
  // Any numbered loop (`for n = 1, N do … "code:" .. tostring(n + 9) … .. n`) becomes one row: keys 1…0
  // (or 1…N), description "… 1…N".
  const src = readFileSync(join(BINDINGS, file), "utf8").replace(/for (\w+) = 1, (\d+) do([\s\S]*?)\nend/g, (_, v, n, body) =>
    `for ${v} = 1, ${n} do` + body.replace(new RegExp(`code:" \\.\\. tostring\\(${v} \\+ 9\\)`, "g"), `code:1…${n % 10}"`)
      .replace(new RegExp(`\\.\\. ${v}\\b(?!\\s*[+)])`, "g"), `.. "1…${n}"`) + "\nend");
  const vars = {}; for (const m of src.matchAll(/^\s*local (\w+) = "([^"]*)"$/gm)) vars[m[1]] = m[2];
  for (const m of src.matchAll(/^\s*local (\w+) = keyboard\.key\("(\w+)"\)$/gm)) vars[m[1]] = KEYNAME[m[2]] ?? m[2];
  const rows = [], seen = new Set(); let matched = 0;
  for (const m of src.matchAll(/o\.bind(?:_toggle|_hold)?\(\s*((?:"[^"]*"|[\w.()" +]+?)(?:\s*\.\.\s*(?:"[^"]*"|[\w.()" +]+?))*)\s*,\s*((?:"[^"]*")(?:\s*\.\.\s*(?:"[^"]*"|\w+))*)\s*,/g)) {
    matched++;
    const k = luaString(m[1].trim(), vars), d = luaString(m[2].trim(), vars);
    if (!k || !d) throw new Error(`bindings/${file}: cannot read ${m[0].slice(0, 120)}`);
    if (seen.has(k + d)) continue;
    seen.add(k + d);
    rows.push(`<tr><td>${keys(k)}</td><td>${esc(d)}</td></tr>`);
  }
  // Calls the pattern above did not match at all, other than the description-less lid switches.
  const calls = [...src.matchAll(/o\.bind(?:_toggle|_hold)?\(/g)].length, nil = [...src.matchAll(/o\.bind(?:_toggle|_hold)?\([^,]+,\s*nil\b/g)].length;
  if (calls - nil !== matched) throw new Error(`bindings/${file}: ${calls - nil - matched} o.bind call(s) the parser does not understand`);
  if (!rows.length) throw new Error(`bindings/${file}: no bindings read`);
  bindCount += rows.length;
  return `<h2>${heading}</h2>\n<table>${rows.join("\n")}</table>`;
}).join("\n");
add("/keybindings", {
  title: "Omarchy keybindings: every default shortcut, with a live desktop to try them · unomarchy",
  description: `All ${bindCount} default Omarchy key bindings from Omarchy ${VERSION}: windows, workspaces, apps, menus, screenshots, media. Try each one live in a browser tab.`,
  h1: "Omarchy keybindings",
  body: `<p>Every default key binding in Omarchy ${esc(VERSION)} (settings ${esc(SETTINGS)}), read from the package the desktop here runs, so this list matches what you get. Inside Omarchy, <kbd>SUPER</kbd><kbd>K</kbd> lists them too.</p>
<p class="note"><b>Try them without installing anything:</b> unomarchy runs Omarchy in this browser tab. There, <b>Alt acts as SUPER</b>, because the browser keeps the Windows and ⌘ keys for itself. To use ⌘ or the Windows key instead, start with <a href="/desktop?super=meta"><code>/desktop?super=meta</code></a>. Some apps below (Obsidian, 1Password and others) are not in the browser version until you install them.</p>
<div class="actions"><a class="cta" href="/play/omarchy">Practice these shortcuts ❯</a><a href="/learn/hyprland">Learn window tiling</a></div>
${bindSections}
<h2>Learn them hands-on</h2>
<p>The fastest way to learn these is to use them. <a href="/desktop">Start Omarchy</a>, press <kbd>Alt</kbd><kbd>Space</kbd> for the menu, <kbd>Alt</kbd><kbd>Return</kbd> for a terminal, and <kbd>Alt</kbd><kbd>K</kbd> for this list inside the desktop.</p>`,
});

// ── Themes ──────────────────────────────────────────────────────────────────────────────────────
const THEMES = readdirSync(join(OMARCHY, "themes")).filter((t) => {
  if (existsSync(join(OMARCHY, "themes", t, "colors.toml"))) return true;
  console.warn(`! theme ${t} has no colors.toml: left out`); return false;
}).sort();
if (!THEMES.length) throw new Error(`omarchy ${VERSION} has no themes under usr/share/omarchy/themes`);
for (const t of THEMES) if (!/^[a-z0-9-]+$/.test(t)) throw new Error(`theme directory "${t}" would get an address the Worker does not serve (deploy/worker.mjs CLEAN)`);
const titleOf = (t) => t.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
mkdirSync(join(SITE, "assets/themes"), { recursive: true });
function picture(t) {
  const src = join(OMARCHY, "themes", t, "preview.png"), out = join(SITE, "assets/themes", `${t}.jpg`);
  if (!existsSync(src)) { console.warn(`! theme ${t} has no preview.png: its page has no picture`); return null; }
  if (!existsSync(out) || statSync(out).mtimeMs < statSync(src).mtimeMs) {
    // Written beside the picture and moved into place, so a failed run never leaves a half picture behind.
    const tmp = join(dirname(out), `.${t}.tmp.jpg`);
    try { execFileSync("sips", ["-Z", "1280", "-s", "format", "jpeg", "-s", "formatOptions", "72", src, "--out", tmp], { stdio: ["ignore", "ignore", "pipe"] }); }
    catch (e) {
      if (e.code !== "ENOENT") throw new Error(`sips could not convert ${src}: ${String(e.stderr || e.message).trim()}`);
      execFileSync("magick", [src, "-resize", "1280x", "-quality", "72", tmp]); // no sips: not a Mac
    }
    if (!existsSync(tmp)) throw new Error(`no picture was written for theme ${t}`);
    renameSync(tmp, out);
  }
  return `/assets/themes/${t}.jpg`;
}
const themeData = THEMES.map((t) => {
  const colors = Object.fromEntries([...readFileSync(join(OMARCHY, "themes", t, "colors.toml"), "utf8").matchAll(/^(\w+)\s*=\s*"([^"]*)"/gm)].map((m) => [m[1], m[2]]));
  return { t, name: titleOf(t), colors, img: picture(t), mode: colors.mode === "light" ? "light" : "dark" };
});
// The runtime accepts only IDs from the package used to generate these pages.
writeFileSync(join(SITE, "theme-list.mjs"), `// Generated by tools/build-pages.mjs from Omarchy ${VERSION}.\nexport const omarchyVersion = "${VERSION}";\nexport const themes = ${JSON.stringify(themeData.map(({t: slug, name, mode}) => ({ slug, name, mode })), null, 2)};\n`);
const SWATCHES = ["background", "foreground", "accent", "red", "yellow", "green", "cyan", "blue", "magenta"];
const HOWTO = `<ol>
<li>To change the theme on your own browser desktop, <a href="/desktop">open Omarchy</a>.</li>
<li>Press <kbd>Alt</kbd><kbd>Ctrl</kbd><kbd>T</kbd> for the theme picker (<kbd>SUPER</kbd><kbd>Ctrl</kbd><kbd>T</kbd> on an installed Omarchy), or open the menu with <kbd>Alt</kbd><kbd>Space</kbd> and choose <b>Appearance</b> › <b>Theme</b>.</li>
<li>Pick it. The whole desktop changes at once: the bar, the terminal, the editor, the wallpaper.</li>
</ol>`;
add("/themes", {
  title: `All ${THEMES.length} Omarchy themes, with previews · unomarchy`,
  description: `Every theme that ships with Omarchy ${VERSION}: ${themeData.slice(0, 6).map((d) => d.name).join(", ")} and more. See each one, then switch to it live in a browser tab.`,
  h1: `All ${THEMES.length} Omarchy themes`, wide: true,
  body: `<p>The themes that ship with Omarchy ${esc(VERSION)}, from the package the desktop here runs. Each one restyles the whole desktop at once. Pictures are Omarchy's own theme previews; the themes belong to their authors.</p>
<div class="actions"><a class="cta" href="/play/themes">Learn to switch themes ❯</a><a href="/explore#themes">Browse runnable previews</a></div>
<div class="grid">${themeData.map((d) => `<a href="/themes/${d.t}">${d.img ? `<img src="${d.img}" width="1280" height="720" loading="lazy" alt="The ${esc(d.name)} theme for Omarchy">` : ""}<div>${esc(d.name)} <span class="dim">· ${d.mode}</span></div></a>`).join("\n")}</div>
<h2>How to switch themes in Omarchy</h2>${HOWTO}`,
  jsonld: [{ "@context": "https://schema.org", "@type": "ItemList", itemListElement: themeData.map((d, i) => ({ "@type": "ListItem", position: i + 1, url: `${ORIGIN}/themes/${d.t}`, name: `${d.name} Omarchy theme` })) }],
});
themeData.forEach((d, i) => {
  const prev = themeData[(i + themeData.length - 1) % themeData.length], next = themeData[(i + 1) % themeData.length];
  add(`/themes/${d.t}`, {
    title: `${d.name}: Omarchy theme preview and colours · unomarchy`,
    description: `The ${d.name} theme for Omarchy (${d.mode}): a preview, its colour palette, and how to switch to it. Try it live in a browser tab, nothing to install.`,
    h1: `${d.name} for Omarchy`,
    image: d.img || undefined,
    body: `${d.img ? `<img class="shot" src="${d.img}" width="1280" height="720" alt="The Omarchy desktop in the ${esc(d.name)} theme">` : ""}
<p>${esc(d.name)} is one of the ${THEMES.length} themes that ship with Omarchy ${esc(VERSION)}. It is a ${d.mode} theme.</p>
<div class="actions"><a class="cta" href="/hyprland/${d.t}">Open ${esc(d.name)} in Hyprland ❯</a>${copy(`/hyprland/${d.t}`, "Copy theme link")}<a href="/try/${d.t}">Quick preview</a></div>
<p class="dim">Open Omarchy’s own Hyprland and Quickshell desktop or use the faster browser interface for a quick preview. Both start fresh and leave your saved setup alone.</p>
<h2>Colours</h2>
<table>${SWATCHES.filter((k) => d.colors[k]).map((k) => `<tr><td><span class="sw" style="background:${esc(d.colors[k])}"></span>${k}</td><td><code>${esc(d.colors[k])}</code></td></tr>`).join("")}</table>
<h2>Switch to ${esc(d.name)}</h2>${HOWTO}
<p class="dim">Previous: <a href="/themes/${prev.t}">${esc(prev.name)}</a> · Next: <a href="/themes/${next.t}">${esc(next.name)}</a> · <a href="/themes">All themes</a></p>`,
  });
});

// The same renderer runs offline for contributors.
const { lessons, pages: course } = coursePages(themeData, VERSION);
writeCatalog(lessons);
for (const [path,html] of course) pages.set(path,html);

add("/omarchy-vs-traditional-desktop", {
  title: "Omarchy vs a traditional desktop, with hands-on examples · unomarchy",
  description: "Try keyboard-driven tiling, workspaces and themes in an Omarchy browser session. Compare the workflow with manually arranging overlapping windows.",
  h1: "Omarchy vs a traditional desktop",
  body: `<p class="lead">Try arranging two terminals, switching to a new workspace and coming back. Which approach feels easier on your keyboard?</p>
<div class="actions"><a class="cta" href="/play/hyprland">Try tiling in the browser ❯</a>${copy("/omarchy-vs-traditional-desktop")}</div>
<table>
<thead><tr><th>Task</th><th>With overlapping windows</th><th>With Omarchy defaults</th></tr></thead>
<tbody>
<tr><td>Open two terminals</td><td>Drag and resize each window, or use your desktop’s snap controls.</td><td>Press <kbd>Alt</kbd><kbd>Return</kbd> twice in the tab. The windows tile automatically.</td></tr>
<tr><td>Move focus</td><td>Click another window or cycle through the open apps.</td><td>Use <kbd>Alt</kbd> and an arrow to focus a neighboring window.</td></tr>
<tr><td>Set work aside</td><td>Minimize windows or move to another virtual desktop.</td><td>Switch to workspace 2 with <kbd>Alt</kbd><kbd>2</kbd>. Return with <kbd>Alt</kbd><kbd>1</kbd>.</td></tr>
</tbody>
</table>
<h2>Which workflow suits you?</h2>
<p>Automatic tiling helps when you often pair an editor with a terminal. If you like to position windows freely, compare how much time you spend resizing them with the time it takes to learn the keys. Many desktops support both approaches.</p>
<h2>What this trial covers</h2>
<p>The fast browser version draws the shell in the page and uses Alt or Option for SUPER. It lets you practice a workflow. For everyday performance, hardware support or a full system session, <a href="/try-omarchy">compare other ways to try Omarchy</a>.</p>
<p><a href="/keybindings">Browse the shortcuts</a> or <a href="/learn/themes">try a theme</a>.</p>`,
});

// ── Ways to try Omarchy ─────────────────────────────────────────────────────────────────────────
// Facts about the other ways, here and in PLATFORMS below, checked 2026-12-15 against their own
// READMEs and pages (the Linux Flatpak's repository is archived). unomarchy's own come from README.md
// and docs/measurements.md.
const WAYS = `<table class="ways">
<tr><th></th><th>What it is</th><th>Needs</th><th>Good for</th></tr>
<tr><td><b>unomarchy</b> (this site)</td><td>Omarchy's own programs on Arch Linux ARM, running inside your browser tab on your own computer; the page draws the windows in place of Hyprland</td><td>A current Chrome, Edge or other Chromium browser (Firefox or Safari where they have JSPI). First visits need a substantial download.</td><td>Trying shortcuts on a compatible computer. The regular desktop can keep changes in the browser when storage is available.</td></tr>
<tr><td><a href="https://tryomarchy.dev/" rel="noopener">tryomarchy.dev</a></td><td>Real Omarchy running on a server near you, streamed to your tab as video (unofficial, by Emir Beganovic)</td><td>A browser and a good connection</td><td>A quick, fast look; sessions are 15 minutes (extendable) and thrown away after</td></tr>
<tr><td><a href="https://github.com/omacom/try-omarchy" rel="noopener">Try Omarchy</a> for Mac</td><td>Omarchy's official app: a virtual machine</td><td>An Apple Silicon Mac, macOS 15 or newer, about 15 GB free; a 3 GB download on first launch</td><td>Full speed on a Mac, for days of use</td></tr>
<tr><td><a href="https://github.com/omacom/try-omarchy-windows" rel="noopener">Try Omarchy</a> for Windows</td><td>The same idea for Windows: a virtual machine</td><td>Windows 10 or 11, x86-64, hardware virtualisation; about 2 GB downloaded</td><td>Full speed on a Windows PC</td></tr>
<tr><td>A virtual machine you set up</td><td>Omarchy's ISO in UTM, VirtualBox, VMware or virt-manager</td><td>A VM app, the ISO, some setup time</td><td>Linux hosts, and anyone who wants full control</td></tr>
<tr><td>Installing it</td><td>Omarchy on a real disk</td><td>A spare computer or partition</td><td>Actually using it every day</td></tr>
</table>`;
const PLATFORMS = {
  mac: { name: "Mac", body: `<p>Two good ways, and they suit different moments.</p>
<ul>
<li><b>In this browser tab, with unomarchy.</b> No installer needed. The first visit downloads the desktop into browser storage. It needs a current Chrome, Edge or other Chromium browser. It is slower than a real install, because the processor is emulated in the page; it is for trying Omarchy and learning its keys.</li>
<li><b>The official <a href="https://github.com/omacom/try-omarchy" rel="noopener">Try Omarchy</a> app.</b> A virtual machine at close to full speed. It needs an Apple Silicon Mac with macOS 15 or newer and about 15 GB free, and downloads a 3 GB image on first launch.</li>
</ul>
<p>Start in the tab to see whether you like it; move to the app or an install when you want speed.</p>
<h2>Keys on a Mac</h2><p>In the tab, <kbd>Option</kbd> acts as SUPER, because Safari and Chrome keep <kbd>⌘</kbd> for themselves. To use <kbd>⌘</kbd>, start with <a href="/desktop?super=meta"><code>/desktop?super=meta</code></a>; full screen lets the page catch more keys.</p>` },
  windows: { name: "Windows", body: `<ul>
<li><b>In this browser tab, with unomarchy.</b> Nothing to install, no virtualisation settings, no admin rights: open Chrome or Edge and start it. Slower than a real install (the processor is emulated in the page), made for trying Omarchy and learning its keys.</li>
<li><b>The official <a href="https://github.com/omacom/try-omarchy-windows" rel="noopener">Try Omarchy for Windows</a>.</b> A virtual machine at close to full speed. It needs Windows 10 or 11 on x86-64 with hardware virtualisation, and downloads about 2 GB.</li>
</ul>
<p>A browser tab may work on a managed laptop if the browser allows the download and has enough memory.</p>
<h2>Keys on Windows</h2><p>In the tab, <kbd>Alt</kbd> acts as SUPER, because the browser and Windows keep the Windows key. To try the Windows key, start with <a href="/desktop?super=meta"><code>/desktop?super=meta</code></a> in full screen.</p>` },
  linux: { name: "Linux", body: `<ul>
<li><b>In this browser tab, with unomarchy.</b> Nothing to install on your distribution. A current Chromium-based browser, or Firefox where it has JSPI. Slower than a real install; made for trying Omarchy and learning its keys.</li>
<li><b>A virtual machine.</b> Omarchy's ISO in virt-manager, GNOME Boxes or VirtualBox. The official Linux app (a Flatpak) is archived and no longer updated.</li>
<li><b>Install it.</b> Omarchy installs on its own disk or partition from its ISO.</li>
</ul>` },
  chromebook: { name: "Chromebook", body: `<p>A Chromebook cannot run Omarchy's virtual-machine apps, and installing Linux distributions on one is work. You can try running unomarchy in a current Chrome tab. Device policies and memory limits may affect startup.</p>
<ul>
<li>It needs the current Chrome, which ChromeOS keeps updated.</li>
<li>The machine uses 2 GB of memory by default, on top of Chrome itself; on a Chromebook with little memory, close other tabs, or lower it with <a href="/options.html">a start option</a>.</li>
<li>We have not tested it on a Chromebook ourselves yet. If you try it, <a href="https://github.com/yuanhao/unomarchy/issues">tell us how it went</a>.</li>
</ul>` },
};
const FAQ = [
  ["Is this real Omarchy?", `Its programs are. It is Omarchy's own package (omarchy ${VERSION}) on Arch Linux ARM, and its menu, key bindings, themes and scripts run unchanged. What differs: the page itself places the windows and draws the bar and menu, in place of Hyprland and Omarchy's shell, which are slow on an emulated processor (a page that runs Hyprland itself is at /index.html), and the launcher's search carries one small patch.`],
  ["Do I need to install anything?", "No. It runs in a browser tab. An earlier version of the desktop downloaded about 185 MB at first start. Later visits can reuse cached data."],
  ["Is it free?", "Yes. No account, no time limit."],
  ["Where does it run?", "On your computer, inside the tab: a Linux kernel compiled to WebAssembly. What you type is not sent to this site. The regular desktop keeps changes locally when storage is available. App links, lessons and theme previews start separate temporary sessions."],
  ["How fast is it?", "An earlier live-site test on one Mac took about 13 seconds to start the desktop and 6 to 7 seconds to return. Your connection and hardware affect startup. Heavy programs take longer on the emulated processor."],
  ["Can it go online and install software?", "Yes, through a small relay you run on your own computer, so the connections leave from your network. Then pacman works, from Omarchy's repository and Arch Linux ARM."],
  ["Is it official?", "No. unomarchy is not affiliated with Omarchy, its author or 37signals."],
];
const faqHtml = FAQ.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join("\n");
const faqLd = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
add("/try-omarchy", {
  title: "How to try Omarchy without installing it: every way, compared · unomarchy",
  description: "Try Omarchy in a browser tab, in the official Try Omarchy app for Mac or Windows, in a VM, or streamed. What each needs and what it is good for.",
  h1: "How to try Omarchy without installing it",
  body: `<p>There are several ways to try <a href="https://omarchy.org" rel="noopener">Omarchy</a> before giving it a disk. They differ in what they need from your computer and in how close they are to the real thing.</p>
${START}
<p>Curious about the shortcuts? <a href="/learn/omarchy">Try a first lesson</a> or <a href="/omarchy-vs-traditional-desktop">compare the workflow with a traditional desktop</a>.</p>
${WAYS}
<h2>By computer</h2>
<ul>${Object.entries(PLATFORMS).map(([k, p]) => `<li><a href="/try-omarchy-on-${k}">Try Omarchy on ${p.name}</a></li>`).join("")}</ul>
<h2>Questions</h2>
${faqHtml}`,
  jsonld: [faqLd],
});
for (const [k, p] of Object.entries(PLATFORMS)) add(`/try-omarchy-on-${k}`, {
  title: `Try Omarchy on ${p.name} without installing Linux · unomarchy`,
  description: `How to try Omarchy on a ${p.name}: in a browser tab with nothing to install, or ${k === "mac" || k === "windows" ? "in the official Try Omarchy app" : k === "linux" ? "in a virtual machine" : "in Chrome itself"}. What each needs.`,
  h1: `Try Omarchy on ${p.name}`,
  body: `${p.body}\n${START}
<h2>What to try first on ${p.name}</h2>
<p>Try <a href="/learn/omarchy">opening a terminal and switching workspaces</a>. Use <kbd>${k === "mac" ? "Option" : "Alt"}</kbd> for SUPER. If the host keeps a shortcut, try full screen or use the menu. For a single application, <a href="/app/vim">try Vim</a> in its own tab.</p>
<p><a href="/try-omarchy">All the ways to try Omarchy, compared</a></p>`,
});

// ── How it works ────────────────────────────────────────────────────────────────────────────────
add("/how-it-works", {
  title: "How Omarchy runs in a browser tab: Linux in WebAssembly · unomarchy",
  description: "unomarchy boots Arch Linux ARM and Omarchy inside a browser tab: a Linux kernel compiled to WebAssembly, an emulated processor, a disk streamed and kept in browser storage, and a desktop drawn by the page.",
  h1: "How Omarchy runs in a browser tab",
  body: `<p>Nothing runs on a server. The page starts a whole Linux machine inside your browser tab and boots Omarchy in it.</p>
<h2>The machine</h2>
<ul>
<li><b>A Linux kernel compiled to WebAssembly</b> (<a href="https://github.com/pithings/unkernel" rel="noopener">unkernel</a>), with its processor and devices emulated in the page. The browser needs threads and shared memory for it, which it gives only to a cross-origin isolated page, and a WebAssembly feature called JSPI.</li>
<li><b>Arch Linux ARM</b> with Omarchy's own package repository, so <code>pacman</code> and Omarchy's commands work as on a real install. Omarchy itself is its <code>omarchy</code> package (${esc(VERSION)} today).</li>
<li><b>2 GB of memory</b> by default, 1 to 4 GB with <a href="/options.html">start options</a>.</li>
</ul>
<h2>The disk</h2>
<ul>
<li>The browser downloads the parts of the system image needed to start and can reuse cached data later. A previous desktop build downloaded about 185 MB to start and read about 190 MB more when Chromium first opened. Standalone app links have a separate startup path.</li>
<li>The ordinary desktop can keep your changes in browser storage, up to 4 GB. If storage is unavailable or full, changes may be temporary. <code>?keep=0</code> starts a machine that stores nothing.</li>
</ul>
<h2>The screen and the keys</h2>
<ul>
<li>Hyprland and Omarchy's shell are slow on an emulated processor, so the page takes their place: it places the windows and draws the bar, Omarchy's menu, the app grid and the theme picker. What runs in them is Omarchy's own: the menu's model and search, the menu definitions, the key bindings, the themes and every <code>omarchy-*</code> script. A page that runs Hyprland itself, slower, is at <a href="/index.html">/index.html</a>.</li>
<li>Your keys, mouse and clipboard pass into the machine.</li>
<li>The browser keeps the Windows and ⌘ keys, so Alt acts as SUPER by default (<a href="/keybindings">all the key bindings</a>).</li>
</ul>
<h2>The network</h2>
<p>The machine starts offline. It goes online through a small relay you run on your own computer (<a href="/internet.html">how, and why</a>), so its connections leave from your network and none pass through this site.</p>
<h2>Speed</h2>
<p>An earlier live-site test on one Mac took about 13 seconds to reach the desktop and 6 to 7 seconds on a return visit. Timing varies by device, network and workload. The measurements are in <a href="https://github.com/yuanhao/unomarchy/blob/main/docs/measurements.md">the repository</a>.</p>
${START}`,
});

// ── The homepage: its FAQ (visible, and as FAQPage data) and its SoftwareApplication data, between markers ──
const app = { "@context": "https://schema.org", "@type": "SoftwareApplication", name: "unomarchy", alternateName: "Omarchy in your browser",
  description: "Omarchy (DHH's Arch Linux desktop) running inside a browser tab, on your own computer. Unofficial.",
  url: ORIGIN + "/", applicationCategory: "OperatingSystem", operatingSystem: "Any, in a current browser (Chromium-based; Firefox or Safari with JSPI)",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" }, isAccessibleForFree: true, license: "https://github.com/yuanhao/unomarchy/blob/main/LICENSE",
  codeRepository: "https://github.com/yuanhao/unomarchy", author: { "@type": "Person", name: "Yuanhao Li", url: "https://x.com/yuanhao" } };
const homeFile = join(SITE, "home.html");
let home = readFileSync(homeFile, "utf8");
const between = (text, name, inner) => {
  const re = new RegExp(`(<!-- seo:${name}:start[^>]*-->)[\\s\\S]*?(<!-- seo:${name}:end -->)`);
  if (!re.test(text)) throw new Error(`home.html has no seo:${name} markers`);
  return text.replace(re, (_, a, b) => `${a}${inner}${b}`);
};
home = between(home, "ld", `\n${[app, faqLd].map((j) => `<script type="application/ld+json">${JSON.stringify(j)}</script>`).join("\n")}\n`);
home = between(home, "faq", `
<section id="faq" style="padding: clamp(64px, 10vw, 120px) 0 0; max-width: 760px">
<h2 style="margin: 0 0 28px; font-size: clamp(30px, 5vw, 60px); line-height: 1.05; color: var(--hi); font-weight: 800; letter-spacing: -0.03em">Questions.</h2>
${FAQ.map(([q, a]) => `<h3 style="margin: 22px 0 6px; font-size: 16px; color: var(--hi)">${esc(q)}</h3>\n<p style="margin: 0">${esc(a)}</p>`).join("\n")}
<p style="margin: 26px 0 0; font-size: 13px; color: var(--mute)">Other ways to try it, and when each is the better choice: <a href="/try-omarchy">how to try Omarchy without installing it</a>.</p>
</section>
`);
writeFileSync(homeFile, home);

// ── Write ───────────────────────────────────────────────────────────────────────────────────────
mkdirSync(join(SITE, "themes"), { recursive: true });
// Themes Omarchy no longer ships: their pages and pictures go, or the Worker would keep serving them.
for (const f of readdirSync(join(SITE, "themes"), { withFileTypes: true }).filter((f) => f.isFile())) if (!THEMES.includes(f.name.replace(/\.html$/, ""))) rmSync(join(SITE, "themes", f.name));
for (const f of readdirSync(join(SITE, "assets/themes"))) if (!THEMES.includes(f.replace(/\.jpg$/, ""))) rmSync(join(SITE, "assets/themes", f));
for (const [path, html] of pages) {
  const file = join(SITE, `${path.slice(1)}.html`); // never "/": that is home.html, edited by hand
  mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, html);
}
// Everything a search engine should find: the homepage, about, the pages above, and the start options
// and internet pages.
const urls = ["/", "/about", "/options.html", "/internet.html", ...pages.keys()];
writeFileSync(join(SITE, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${ORIGIN}${u}</loc></url>`).join("\n")}
</urlset>
`);
writeFileSync(join(SITE, "llms.txt"), `# unomarchy

> Omarchy (DHH's Arch Linux + Hyprland desktop) running inside a browser tab, on the visitor's own computer. Free, no account, nothing to install. Unofficial: not affiliated with Omarchy or 37signals.

- Start it: ${ORIGIN}/desktop
- Curated apps, lessons and temporary theme previews: ${ORIGIN}/explore
- Hands-on Omarchy lessons in shortcuts, tiling, workspaces and themes: ${ORIGIN}/learn
- Try one app in a temporary session: ${ORIGIN}/app/vim, ${ORIGIN}/app/terminal or ${ORIGIN}/app/python
- How window management works: ${ORIGIN}/omarchy-vs-traditional-desktop
- Ways to try Omarchy without installing it, compared (browser tab, Try Omarchy app for Mac and Windows, tryomarchy.dev, a VM): ${ORIGIN}/try-omarchy
- Every default Omarchy key binding (Omarchy ${VERSION}): ${ORIGIN}/keybindings
- All ${THEMES.length} Omarchy themes with previews: ${ORIGIN}/themes
- How it works (Linux compiled to WebAssembly): ${ORIGIN}/how-it-works
- What is inside, licences, and what data is collected: ${ORIGIN}/about
- Source: https://github.com/yuanhao/unomarchy

## Facts
${FAQ.map(([q, a]) => `- ${q} ${a}`).join("\n")}
`);
console.log(`→ ${pages.size} pages (${bindCount} key bindings, ${THEMES.length} themes, Omarchy ${VERSION}), sitemap.xml with ${urls.length} addresses, llms.txt`);
