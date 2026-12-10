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

## Responsiveness

The machine's processor is emulated (an interpreter and a JIT for aarch64 code), so what costs time
is processor work, not drawing: graphics already run on the visitor's GPU through WebGL2.
- Animations, blur and shadows off (the default; a switch turns them on): a terminal opens in 0.9 s
  instead of 2.4 s.
- The pointer on screen is the visitor's own, so it never waits for the machine.
- For about 30 s after the desktop appears Omarchy's shell is still settling (35 to 100% of one
  processor); after that the idle machine uses 4 to 8%.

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

## Tried, no gain

Starting with the caches of an earlier start (Qt, Mesa shaders) in the home: 13.6 s, 18.8 s and
13.8 s against 13 to 15 s without. Not worth baking into the image.
