# Measurements

Measured 2026-12-10 with headless Chromium (software GL) on an Apple-silicon Mac, unkernel
0.3.0-261207. "Ready" is from opening the page to Omarchy's bar being drawn. A real browser with a GPU
draws faster; a slower connection makes a first visit longer. One to three runs each, so read these as
sizes, not as benchmarks.

| | Arch image (default) | Debian image |
| --- | --- | --- |
| Image | 1152 MB | 544 MB |
| Boot pack (what a first visit downloads) | 319 MB | 227 MB |
| Ready, local server | 15 s | 11 s |
| Ready, live site, first visit | 23.5 s and 33.8 s (two runs) | not measured with the prepared home |
| Ready, live site, return visit | 13 to 16 s | not measured with the prepared home |
| Downloaded on a return visit | about 2 MB | 0 (local) |
| End-to-end test | 21 of 21 | 21 of 21 |

## What changed the numbers

- **Boot pack and service worker.** A start reads about 700 separate pieces of the image. Fetched one by
  one from the live site that took 85 s (Debian image); as one stream kept in the browser, 35 s on a
  first visit and nothing to download afterwards.
- **Home prepared at build.** Omarchy's theme setup took 17 s of every start inside the machine and 1 s
  in the build. Starts went from about 30 s to 11 s (Debian, local).
- **What is left** in a start, in order: unkernel's boot (under 1 s), udev (1.4 s), Hyprland (3 s),
  Omarchy's shell drawing its bar (the rest).

## Against the first estimates

`docs/requirements.md` first guessed under 10 s for a return visit, under 20 s for a first visit and
under 150 MB. Measured: 13 to 16 s, 24 to 34 s (two runs each) and 320 MB, and the requirements now carry the measured values.
The Debian image is closer to the guesses (11 s locally, 227 MB) but is not Arch.

## Responsiveness (2026-12-10)

`node tools/bench.mjs` measures from the page's own input event to pixels on its canvas, in headless
Chromium on the real GPU (an M2 Mac); `node tools/profile.mjs` says which programs did the work.

| | Before | Now |
| --- | ---: | ---: |
| A key typed in the terminal reaches the screen | 33 to 46 ms | 33 to 46 ms (2 to 3 frames) |
| A window dragged | 60 frames/s | 60 frames/s |
| Workspace switch | 65 ms | 65 ms |
| A terminal opens, first / later ones | 1150 / 715 ms | 910 / 450 ms |
| The launcher opens, first / later | 1.6 s / 0.08 s | 1.5 s / 0.08 s |
| A key typed in the launcher, first two letters | 0.8 to 1.0 s | 0.45 to 0.65 s |
| A key typed in the launcher, later letters | 0.25 to 0.3 s | 0.05 s to the text, 0.2 s to the list |
| The browser opens (test suite) | 20 to 40 s | 13 s |
| Work after the desktop appears | 25 G instructions, 30 s | 20 G, 15 s |
| Idle | half of all work was two crashing helpers | under 1 M instructions/s |

Drawing is not what costs time: graphics run on the visitor's GPU through WebGL2, the renderer never
waited for the GPU (5 short waits a second), the page's thread had no long task, and Hyprland used a
quarter of one processor with a terminal printing without pause. What costs time is processor work.

**The processor.** Against the same programs on the same Mac (arm64 Linux in a VM):

| | Native | In the tab | Slower by |
| --- | ---: | ---: | ---: |
| gzip, 32 MB | 0.60 s | 3.0 s | 5 |
| sha256, 64 MB | 0.05 s | 0.38 s | 8 |
| sort, 400 000 numbers | 0.05 s | 0.85 s | 16 |
| jq, sum of 200 000 | 0.05 s | 1.5 s | 28 |
| bash, 100 000 loop turns | 0.11 s | 3.2 s | 28 |
| Python, 3 M loop turns | 0.20 s | 6.5 s | 33 |
| `bash -c true`, 20 times | 0.01 s | 0.36 s | 36 |

Tight loops are 5 times slower; interpreters (bash, Python, jq, and Qt's QML engine behaves the same)
about 30 times, because every indirect jump and return leaves compiled code; a program that lives for
milliseconds never reaches the compiler at all. unkernel's notes give the same figure from the other
side (10 to 13 host cycles for each guest instruction on Perl) and list the designs its author
measured and rejected: registers as wasm parameters, direct links between compiled blocks, a hashed
dispatch for indirect jumps, guest call and return as wasm call and return, larger regions (each
within a few percent either way). Omarchy is made of exactly this kind of code: its shell is QML and JavaScript,
and nearly every action runs a chain of bash scripts. That is the ceiling, and it is an emulator
design question, not a setting.

**What was cut.**
- The image lacked `python-gobject`, which Omarchy's installer brings. Two of the shell's helpers
  (`screensaver.py`, `indicator.py`) crashed at import and were started again every five seconds:
  48% of all instructions while the desktop was in use. With `qt6-imageformats` the wallpaper (webp)
  is drawn too.
- One terminal server (`foot --server`): a new terminal is a window of a running program.
- `magick` remembers its answer for the same arguments and file. The bar samples the 5120x2880
  wallpaper behind it at start and whenever its widgets move (a window opening), 4 s each time.
- unkernel 0.3.0-261208: 6% on the Python loop, nothing else moved.
- Animations, blur and shadows are off by default (a terminal opened in 2.4 s with them), and the
  pointer on screen is the visitor's own, so it never waits for the machine.

- The launcher searches with an index and rebuilds its list once for the keys already waiting
  (`patches/omarchy-menu-search.patch`, applied to the image's copy of Omarchy at build; the patch says
  what and why). The list is rebuilt in 35 ms instead of 135; the same rows in the same order (compared
  against the original functions on 400 random menus, and on screen).

**What is left, and why.**
- The launcher runs 366 shell checks at every open (which rows apply to this machine): 2.2 s on all
  four processors. After the patch a key still costs about 0.15 s of Qt making the rows and their
  icons, and the first letter makes 150 of them.
- Opening a terminal is five bash scripts before the terminal (20 to 40 ms each here, 0.5 ms natively).
- After the desktop appears, Qt compiles the shell's QML for about 7 G instructions. Qt's disk cache
  does not apply: Quickshell serves its files under its own scheme.

**Why unkernel.dev feels faster.** Its desktop is not a Linux desktop: the windows, dock, launcher and
menus are the page's own (React, in the DOM), and its terminals are a web terminal. Only what runs
inside a window is emulated. Here the compositor, the bar and the launcher are Omarchy's own programs
running on the emulated processor, which is the point of this page and its cost.

**A new renderer for Hyprland** (Vulkan, onto WebGPU) would not help: the present path is at the
display's rate already and nothing waits for the GPU. It would also be slower today, because guest
Vulkan frames come back by readback. Hyprland has one renderer (OpenGL ES); a second one is a rewrite
of that part of the compositor, months of work, for no gain here.

Where the Hyprland page's time goes (2026-12-11, Hyprland 0.57.2, 36 s after the start): Hyprland had used 6 s of
processor time and 160 MB, Xwayland 1 s and 64 MB, Quickshell 35 s and 240 MB. With Quickshell stopped the machine
was 0.5% busy. So Hyprland is cheap here; Omarchy's shell is the cost, and that is the part the fast page draws itself.

## Not possible with this unkernel

Restoring a snapshot of a running desktop would make a start near instant. `vm.snapshot()` refuses
while the GPU desktop runs ("virtio-gpu resources in flight").

## The browser inside

Opening Chromium for the first time reads about 190 MB more of the image, in some 440 pieces. Fetched
one by one over the internet that was a long wait, so it is a second pack (`<image>.more.pack`) that the
page downloads in the background once the desktop is up; after it has arrived, opening the browser
downloads nothing. The window itself takes 20 to 40 s to appear: that is the emulated processor
starting Chromium, not the network.

## Agents inside (2026-12-10, local relay)

Installed from inside the machine with Omarchy's own packages, then started with `--version`:
Claude Code 2.1.341, opencode 2.5.1 (28 s to install), Codex 0.175.0 (466 MB installed). The machine
has about 1 GB of room for installed software: opencode and Codex together did not fit, each alone
did. No agent was logged in or used for a conversation here; yoyo asks for its key on first run.

## The fast page (2026-12-10, M2, headless Chromium, local server, image with the relay)

`fast.html`: the same image, no Hyprland and no Omarchy shell in the machine; the page places windows
and draws the bar, menu and app grid (`node test/fast.test.mjs` prints these).

| | page running Hyprland | fast page |
|---|---|---|
| ready after the page opens | 12 to 13 s, then about 15 s settling | 3.0 to 3.1 s |
| Omarchy menu opens | 1.5 s | 7 to 10 ms |
| a key in the menu's search | 0.05 to 0.65 s | 17 to 21 ms |
| app grid opens | as the menu | 15 to 23 ms |
| a terminal | not measured here | 0.3 s (first one 1.2 to 1.9 s) |
| Chromium's window | 11 to 13 s | 5.7 s |
| memory used at rest | not measured here | 85 MB |

A theme change through Appearance > Theme recolours the page 2.2 to 2.4 s after Enter; that time is
`omarchy-theme-set` on the emulated processor. The keybindings list (208 rows) comes from
`omarchy-menu-keybindings`.

### Start time on the live site (2026-12-12, M2, headless Chromium, `?net=0&keep=0`, one run each)

The 3.0 to 3.1 s above is a local server. From the live site, in one browser profile: first visit ready
after 13.0 s (14.3 s on the clock), then 6.7 s and 6.2 s on the next two visits. A slower connection makes
the first visit longer; that was not measured.

### Windows, against Hyprland (same image, 1440x900, three terminals)

Read with `hyprctl clients -j` on the page that runs Hyprland and from the page's own boxes on the fast
page. Hyprland runs without animations here (Omarchy turns them off when rendering on the CPU); the fast
page animates with Omarchy's numbers (windows 0.3 s easeOutQuint, pop in from 87%, out 0.12 s).

| | Hyprland | fast page |
|---|---|---|
| two windows | 12,42 701x846 and 727,42 701x846 | the same |
| SUPER+= / SUPER+- | the split moves 100 px, whichever window has the focus | the same |
| SUPER+SHIFT+= with a column of two | the split moves 100 px down | the same |
| drag a border by 150 px | split moves 137 px (the drag starts after the first motion) | 150 px |
| SUPER + right button, corner nearest the pointer, by -80,+60 | both splits follow: -80 and +60 | the same |
| SUPER + left button onto another window | it takes the half of that window under the pointer | the same boxes |
| a new window, key to still picture | 0.8 to 1.2 s | 0.7 s, of which 0.33 s is the animation |
| a resize, key to still picture | 0.25 s, 1 frame | 0.26 s, animated |

Not compared: floating windows beyond move and resize, groups, special workspaces.

### Bluetooth (2026-12-10, fast page, a made-up device from unkernel's FakeGattCentral)

The kernel has the driver; `hci0` appears when the page attaches the controller. BlueZ installed from
inside in 8 s (it is not in the image tested). Panel up 1.6 s after SUPER+CTRL+B, a device listed 4.9 s
after it is added (a 4 s scan), `bluetoothctl connect` succeeds and a GATT read reaches the device. No
real device was tried: a headless browser has no chooser.

## Tried, no gain

Starting with the caches of an earlier start (Qt, Mesa shaders) in the home: 13.6 s, 18.8 s and
13.8 s against 13 to 15 s without. Not worth baking into the image.

QML engine settings (`QV4_FORCE_INTERPRETER`, `QV4_JIT_CALL_THRESHOLD=0`, no disk cache): a key in the
launcher costs the same in each.

## Browsers, a warm Chromium, a content blocker (2026-12-11)

Fast page, machine in memory, local relay, one run each. "Page" is the time until the window's title is the page's.

| | Window | Page |
|---|---|---|
| Chromium, first launch | 7 to 8 s | 8 to 9 s (example.com), about 10 s (a Wikipedia article) |
| Chromium, second launch (its files in the page cache) | 5.5 to 6.5 s | 6 to 7 s |
| Chromium, with a windowless process already running | 3.4 to 3.9 s | 3.4 to 3.9 s |
| the same, a later window | 2.1 to 2.3 s | 2.4 to 2.7 s |
| Firefox, first launch | 20.3 s | 27.4 s |
| Epiphany (WebKitGTK) | 8 to 12 s | not in 90 s cold; 81 s warm |

The windowless process (`chromium --no-startup-window --keep-alive-for-test`) took about 150 MB of available memory and no
measurable processor time once idle. It is started 2 s after the app icons are read, at nice 10, and reniced when up.

uBlock Origin Lite (2026.1210.1510, loaded unpacked with its cookie-notice list enabled by policy): the first launch
went from 6.8 s to 14.0 s (it indexes its rules), and theverge.com and youtube.com took the same processor time to
settle with it as without (about 130 s and 140 s of Chromium's processor time each). From an EU address both sites show
a consent wall first and load their ads only after it, so there was little for it to remove. Not shipped. It also
needs its folder writable by the user, or Chromium refuses it with "Internal error while parsing rules".

youtube.com: placeholders for 45 to 80 s, then the consent dialog; after "Accept all" the home page is YouTube's own
empty one for a visitor without history ("Try searching to get started"); a search shows results within 50 s and a
video plays with sound at about 16% of the machine's processors.

## Heavy sites: where YouTube's time goes (2026-12-11, fast page, 4 processors, 4 GB, local relay, one run each)

Measured inside the machine: Chromium without a window (`--headless=new --dump-dom`, timed) and with one (page
timings read over its debugging port).

| | Result |
|---|---|
| Chromium without a window, an empty local page | 8.4 s (its own start) |
| the same, youtube.com, new profile | 21.7 s |
| the same, second and third time with that profile | 21.8 s, 21.5 s |
| the same with V8's compilers off (`--jitless`) | 22.1 s |
| the same, m.youtube.com with a phone's user agent, first / second | 12.0 s / 8.1 s |
| With a window: first paint / load event after the address is sent | 2.7 s / 13.1 s |
| With a window: the consent dialog is in the page | by 23 s |
| With a window and `--disable-gpu` / `--disable-gpu-rasterization` | load at 13.9 s / 13.8 s: no change |
| Processor time for that load: renderer / browser / GPU process | 57 s / 25 s / 18 s |

A small script test in the same Chromium: recursion 31 ms with the compilers, 362 ms without; object and string
work 0.9 to 1.2 s either way. The machine was 43 to 58% busy throughout, so more processors would not help.

Reading: the time is the site's own JavaScript in the renderer on an emulated processor. Drawing is not it
(GPU settings change nothing), the network is not it (the response is in after 0.3 s), V8's settings are not it,
and a profile used before does not shorten it. The 45 to 80 s recorded earlier included a cold Chromium start,
which the warm Chromium has since removed. A lighter page is the only thing that moved the number (the phone
site: about half). Nothing was changed.

### The phone page for a heavy site (tried, not shipped; 2026-12-11, same set-up, windowed Chromium, cold each time)

A small extension changes the request headers for youtube.com so the site answers with m.youtube.com. Seconds
after the address is sent until the consent dialog is in the page:

| | desktop page | phone page |
|---|---:|---:|
| youtube.com, two runs | 31.1, 24.6 | 9.5, 15.8 |
| a video's address | 60.3 | 16.7 |
| renderer processor time, the video's address | 159 s | 74 s |

The phone layout fills the window's width. Not tried: signing in, comments, playback to the end. Taken out again: it works site by site, not in general.

## The GPU: a model and two benchmarks (2026-12-11, fast page, M2, headless Chromium, 4 GB, `?vk=1`)

`?vk=1` asks unkernel for its Vulkan driver (the guest's Vulkan on the page's WebGPU; `vulkaninfo` names it
`kwvk (WebGPU)`, the page reports `apple metal-3`). OpenGL is on already (virgl on WebGL2).

| | Result |
|---|---|
| Ollama 0.35 with `ollama-vulkan`, installed with pacman | 9 s |
| Qwen2.5 0.5B (q4, 491 MB), on the GPU, all 25 layers | 12.9 and 16.8 tokens/s; 10.6 s to load |
| the same on the emulated processor | 4.2 to 4.7 tokens/s |
| glmark2 (OpenGL ES, 1024x640): build / texture / shading / terrain | 1281 / 1267 / 1339 / 276 frames/s, score 1039 |
| vkmark (Vulkan, 1024x640): vertex / texture / shading | 178 / 200 / 196 frames/s, score 191 |

Two things needed by hand. Ollama leaves an integrated GPU out unless `OLLAMA_IGPU_ENABLE=1` is set beside
`OLLAMA_VULKAN=1`. And `ollama pull` refuses the relay's addresses ("redirect target not allowed ... resolves to
non-public"): the model file was fetched with curl and added with `ollama create`. One model, one prompt, one run
of each; no game was played.

## Desktop performance, 2026-12-15

The release changes how the page draws the desktop and moves fixed assets out of Linux. It keeps Linux Chromium, the existing ARM64 engine and the existing saved machine format. The page reuses controls when only the selection changes. Dragging a divider allows one outstanding size per window, keeps the most recent movement and sends the final size on release. The fallback timer is 120 ms.

### Controlled measurements

These results come from the [candidate measurements](https://github.com/yuanhao/unomarchy/blob/8e99000bc95290f94956c3e9e698fc0e1d422f31/docs/performance-results.md) on an Apple M2 with Node 24.24.0, four guest CPUs, arch-next.erofs and unkernel e33fa0c. Each file or compression comparison uses pooled medians from eight pairs across two boots with reversed starting order. File reads checked hashes and missing files. Compression runs verified the decoded bytes. These numbers measure individual operations.

| Operation | Previous | Release |
| --- | ---: | ---: |
| Main font set, transfer only | 138.00 ms | 7.11 ms |
| Secondary font set, transfer only | 169.11 ms | 7.64 ms |
| 4 MiB generated wallpaper, transfer only | 211.10 ms | 12.19 ms |
| Compress 4 MiB of generated logs, optional filter | 232.33 ms | 35.60 ms |
| Compress 4 MiB of seeded random data, optional filter | 666.95 ms | 86.57 ms |

In [eight measured drags per mode](https://github.com/yuanhao/unomarchy/blob/8e99000bc95290f94956c3e9e698fc0e1d422f31/docs/performance-candidate.md#candidate-verification) with headless Wayland and software rendering, Chromium acknowledged a median of 10 updates during motion with pacing, up from 2.5. Time from release to the final acknowledgement fell from 144.8 to 115.6 ms. Acknowledgements describe guest progress. They cannot establish display latency.

### Controls and limits

- Use `assets=legacy` to compare Base64 asset transport and `resize=immediate` to disable resize pacing.
- In an explicitly disposable desktop, `keep=0&scroll=instant` skips Chromium's smooth scrolling unless the guest already has an explicit preference. Wheel motion can feel abrupt.
- With `keep=0&boost=1`, programs can opt into `uno-gzip` for standard input and output pipes. The browser handles the bytes passed to the command. Test availability with `command -v uno-gzip`. Use `-d` for a single gzip member. GNU gzip remains the default. Compression settings, output size and metadata can differ.
- The filter allows 32 MiB uncompressed and 64 KiB more on the compressed side, two simultaneous calls per guest and a 60-second timeout. The timeout stops `uno-gzip` and frees its slot even if the next program stops reading. Other pipeline stages may still run. A failure can leave partial output. Use a temporary destination and enable `set -o pipefail` in Bash so a successful final stage cannot hide a timeout. Check the pipeline exit status and verify the result before replacing a file.

### Release verification

Run the following checks with the matching image, packs, add-ons and installed Chrome. Each suite uses a temporary browser profile. Hardware mode rejects software rendering and unknown WebGL2 renderers. The Linux desktop test contacts example.com over the local relay.

```sh
export HARDWARE_GPU=1 IMG=arch-next.erofs
node --test test/{runtime,filters,tiler,relay,resize-flow,scroll-option}.test.mjs
node test/fast.test.mjs
node test/desktop.test.mjs
node test/return.test.mjs
```

The [existing two-hour run](https://github.com/yuanhao/unomarchy/blob/8e99000bc95290f94956c3e9e698fc0e1d422f31/docs/performance-results.md#two-hour-stability-run) verified 2,410 keys and 241 compression cycles in a software-rendered guest. The release checks used hardware-backed Chrome on one Mac. They did not repeat the two-hour run or access signed-in user profiles.

The release passed 127 checks on the Apple M2 with ARM64 Node 24.24.0, installed Chrome 159.0.8154.59, ANGLE Metal and arch-next.erofs. This includes 22 focused checks, 76 shell checks, 22 Hyprland checks and 7 return-visit checks. Clipboard transfer worked in both directions. The return visit transferred 0.0 MB of system data. In a separate offline check, Chromium wrote a synthetic one-hour cookie and a local storage marker on a guest loopback page. A disposable visit to the same origin saw neither value. Reopening the stored guest restored both.

### Live pages in Linux Chromium

Two passes compared main `5e2e44e` with release `f4fc8f6`. The first ran main then release. The second ran release then main. Each build started a fresh 1280 × 800 disposable desktop with the local relay, hardware rendering, no browser warm-up and no service worker. Both optional features were off. A fresh guest Chromium profile visited the five public pages in table order. The benchmark read Navigation Timing and Paint Timing inside that guest over a local debugging pipe. No debugging port was exposed.

Each cell gives the first and second observations in milliseconds from navigation start. FCP is first contentful paint. DOM is the end of the DOMContentLoaded event. Both exclude starting the desktop and browser. The checks also looked for the expected page content, since a paint can be a loading placeholder.

| Public page | Main FCP | Release FCP | Main DOM | Release DOM |
| --- | ---: | ---: | ---: | ---: |
| [GitHub](https://github.com/yuanhao/unomarchy) | 5624 / 5128 | 5288 / 5528 | 12395 / 11947 | 12091 / 12181 |
| [Wikipedia](https://en.wikipedia.org/wiki/Linux) | 1384 / 4868 | 4616 / 1564 | 6871 / 4987 | 4686 / 6086 |
| [TodoMVC React](https://todomvc.com/examples/react/dist/) | 912 / 632 | 644 / 796 | 992 / 1099 | 790 / 902 |
| [React Quick Start](https://react.dev/learn) | 1424 / 2932 | 1372 / 1432 | 5041 / 4409 | 4895 / 5038 |
| [YouTube](https://www.youtube.com/watch?v=aqz-KE-bpKQ) | 3004 / 2592 | 2776 / 2820 | 10721 / 10903 | 10794 / 10998 |

All 20 navigations returned HTTP 200 and showed the expected content. Scrolling worked on GitHub, Wikipedia and React Quick Start. In the first pass, the TodoMVC probe found the input but did not confirm an added item. Repeating with a complete Enter key sequence confirmed the new item on both builds. YouTube reached the buffered state on both builds and stayed paused without input.

The timings are mixed. For example, Wikipedia's first paint was slower on the release build in the first pass and faster in the second. Network, cache and page work vary between visits. Two observations per build cannot establish a general improvement or regression in website speed.

YouTube's initial paint and DOM timings cover the first document. A longer observation showed another navigation for the dark theme and a cookie prompt. These page timings therefore understate the wait for interaction on a fresh profile.

In a separate release-only check, the guest declined optional cookies and started the public video with the K shortcut. The video clock advanced from 6.42 s to 11.44 s over a five-second interval. Chromium reported 34 dropped frames out of 352 total at the end of the check. These are cumulative player counters from a short run. They establish playback with some frame loss. There is no paired playback measurement for main.
