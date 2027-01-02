# Changelog

What changed in each release, in plain words. **New** is something a visitor can see or use,
**Fixed** is something that was wrong, **Image** is the system inside the machine. A release that
changes the image says so, because a machine kept in a browser carries only its home folder over to
a new image.

How releases are made: [`docs/releases.md`](docs/releases.md).

## v0.5.0 · 2027-01-02

**[Unomarchy Learn](https://learn.unomarchy.com/) now focuses on eight hands-on Omarchy desktop lessons.** Start by tiling two terminals and finish by [organizing a busy workspace](https://unomarchy.com/learn/arrange).

### New

- Preview Tokyo Night, Gruvbox and Catppuccin Latte on the Learn homepage before starting Linux.
- Open any lesson from the homepage. Each exercise runs on a fresh desktop and checks your work locally. The course remembers your progress in this browser when storage is available.
- [Propose an Omarchy lesson](https://github.com/yuanhao/unomarchy/issues/new?template=lesson.yml) in your own words, or [suggest a theme or app](https://github.com/yuanhao/unomarchy/issues/new?template=showcase.yml) with a public project link and creator credit.
- [Try Gruvbox on Hyprland](https://unomarchy.com/hyprland/gruvbox). Explore and the theme pages share real Omarchy theme sessions running Hyprland and Quickshell in a temporary browser VM. Quick previews and guided lessons still use the faster browser interface.

### Fixed

- Hyprland waits for Omarchy’s bar and wallpaper before showing the desktop. The Omarchy menu can use Quickshell’s built-in interface when the Linux image lacks `socat`.
- Standalone and embedded apps release their Linux machine even if a cleanup callback fails.

### Course changes

- The twelve shell lessons, three bonus labs, lesson editor and agent instructions have been removed. Their old links and embedded lessons no longer work.
- [Explore](https://unomarchy.com/explore) still offers shareable links for 24 themes, the eight desktop lessons and three standalone apps. You can still embed lessons, Terminal, Vim and Python.

### Image

- Browser update only. The existing Omarchy 4.6.1 image on Arch Linux ARM, built 2026-12-10, stays in place.

### Known limits

- Opening Chromium inside the Linux desktop can still cause the browser tab to close on an iPhone.

## v0.4.0 · 2026-12-31

**[Unomarchy Learn](https://learn.unomarchy.com/) is in public beta.** Open a lesson, try it in Linux and check your work in the browser. No installation or account required.

### New

- **20 guided lessons.** Start by [tiling windows in Omarchy](https://unomarchy.com/learn/omarchy) or [opening a Linux terminal](https://unomarchy.com/learn/linux). Eight desktop lessons and twelve shell lessons lead up to a [project](https://unomarchy.com/learn/project) where you compare two backup logs to find out which jobs still fail.
- **Three bonus labs.** Save a file in [Vim](https://unomarchy.com/learn/vim), evaluate an expression in [Python](https://unomarchy.com/learn/python) and inspect an untracked file in [Git](https://unomarchy.com/learn/git).
- **Create a lesson.** [Write and test a terminal exercise](https://unomarchy.com/create-lesson), or start with the [agent instructions](https://unomarchy.com/skills/unomarchy-lesson/SKILL.md). Export the lesson as JSON for community review.
- **Teach from a link.** Share a guide or [embed a practice card](https://github.com/yuanhao/unomarchy/blob/v0.4.0/docs/embedding.md) in a blog or course. Supported sites can run a terminal exercise inline. Every card offers a separate tab.

### Fixed

- Desktop exercises check that you moved the original windows and restored the visible tiles.
- Lessons warn when your browser cannot save progress. Ending an embedded session stops the running guest even when the network is unavailable.
- The course and copied embeds honor `?track=0` even if another tracking setting appears in the link.

### Image

- Browser update only. The existing Omarchy 4.6.1 image on Arch Linux ARM, built 2026-12-10, stays in place.

### Beta notes

- The first exercise downloads Linux. Completion marks stay in this browser when storage is available. Each exercise starts fresh, so copy any work you want to keep before leaving.
- Desktop lessons open in a separate tab from embeds. On iPhone, opening Chromium inside the Linux desktop can still cause the browser tab to close.
- [Suggest a lesson or correction](https://github.com/yuanhao/unomarchy/issues/new?template=lesson.yml). Include the lesson link and the step you tried. Leave personal information out of public issues.

## v0.3.0 · 2026-12-31

### New

- **Try Omarchy in a browser.** Start the desktop or take a short tour. The storage indicator tells you whether this browser can save your work.
- **Share one task.** Open [Terminal](https://unomarchy.com/app/terminal), [Vim](https://unomarchy.com/app/vim) or [Python](https://unomarchy.com/app/python) directly. Each link starts a fresh Linux session. Your files stay with you.
- [Explore](https://unomarchy.com/explore) 24 themes and [practice seven lessons](https://unomarchy.com/learn) covering Omarchy, window tiling, themes, Linux, Vim, Git and Python. You can check your work in the browser.
- On touch screens, tap the terminal to type or use the shortcut bar to send keys such as Super, Ctrl and Escape.
- Usage counts now include completed lessons and link copies. Global Privacy Control and `?track=0` disable tracking. [Read about your data](https://unomarchy.com/about).

### Fixed

- A reset link asks before deleting the saved desktop. Temporary sessions leave it alone.
- Startup can continue when the browser blocks the download cache. Recovery controls remain available during a stalled download.
- Improved window resizing and keyboard focus after closing a guide or cancelling a reset.

### Image

- Browser update only. The existing Omarchy 4.6.1 image on Arch Linux ARM, built 2026-12-10, stays in place. No new installation is needed.

### Known limits

- Opening Chromium inside the Linux desktop can still cause the browser tab to close on an iPhone.

## v0.2.1 · 2026-12-13

### New

- A twenty-second film on the homepage, under the first screen. It plays muted while it is on screen,
  and not by itself for visitors who asked their system for less motion or less data.

## v0.2.0 · 2026-12-13

### New

- **The internet goes through your own computer.** One command starts a small relay there
  (`curl -fsSL https://unomarchy.com/relay.sh | sh`); the page `/internet.html` says how and why,
  and a notification in the desktop points to it while the machine is offline. Your machine's
  traffic leaves from your network and none of it passes through unomarchy.com. There is no
  allowance and no time limit, and with `--lan` the machine can reach your own network, for example
  a model server you run locally.
- `?relay=1` uses the relay for one visit without connecting it first.

### Fixed

- The bar's network icon and the network panel show Omarchy's wired icon when the machine is online
  (they always showed "no connection"), and the panel measures latency by opening a connection,
  since a relay carries no ping.
- The dock's icons take the new theme's colours after a theme change.
- The reset link on the loading screen no longer sits on top of the dock.

### Changed

- **The hosted relay is gone**, and with it the check that you are a person. A machine now starts
  offline until a relay on your computer is connected. Safari cannot reach one, so there the machine
  stays offline.

## v0.1.1 · 2026-12-13

### New

- **unomarchy.com** is the site's address. `www.unomarchy.com` redirects to it, and the earlier
  workers.dev address keeps working. A machine stored under the earlier address stays there: on
  unomarchy.com everyone starts with a fresh one.
- **A way out of a broken machine that is easy to find**: "Broke it? Reset this machine" on the
  loading screen whenever this browser holds a stored machine, and "Start a clean machine" on the
  homepage. Both ask before deleting.

### Fixed

- `?wipe=1` leaves the address once it has wiped, so a reload no longer wipes the new machine too.

## v0.1.0 · 2026-12-12

The first numbered release: everything built so far.

### New

- **The machine** at `/desktop`: Arch Linux with Omarchy's desktop, running in the tab on unkernel.
  The page places the windows and draws Omarchy's bar, menu, app grid, theme picker, panels, dock,
  notifications, tray, lock screen and screensaver from Omarchy's own files; the programs are the
  real ones. Details in [`docs/fast-page.md`](docs/fast-page.md).
- **Kept between visits**: the machine's disk is stored in the browser, up to 4 GB. System > Reset
  This Machine wipes it.
- **Your graphics card**: programs draw through WebGL2, video is decoded by the browser, and `?vk=1`
  turns on Vulkan (experimental).
- **Online** through a relay that admits visitors after a human check, with limits for each.
- **Sound, Bluetooth Low Energy, screenshots, screen recording, the colour picker and night light**,
  each through the browser's own feature.
- **A page handed to your own browser** when a site is too heavy for the machine's.
- **The homepage** at `/`, with five named machines to start.
- **20 start options** in the address and a builder that names each machine (`/options.html`).
- **Usage counts** through PostHog: a page view, a desktop start and how long it took. `?track=0`
  turns them off.
- The page that runs Hyprland and Omarchy's shell themselves stays at `/index.html`.

### Image

- Omarchy 4.6.1 on Arch Linux ARM, built 2026-12-10, with one local patch (`patches/`).

### Known limits

- The processor is emulated: tight loops run about 5 times slower, interpreters about 30 times.
- ARM only; no systemd session; one screen.
- Phones: it starts, but it is not comfortable.
- Safari may delete a stored machine after seven days without a visit.
