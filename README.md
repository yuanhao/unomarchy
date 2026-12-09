# unomarchy

Try [Omarchy](https://omarchy.org) in a browser tab, and learn it there: Hyprland with Omarchy's own
configuration, key bindings, themes, menus and shell, in a Linux that runs in WebAssembly
([unkernel](https://github.com/pithings/unkernel)). Nothing is installed and nothing leaves the tab.

**Unofficial.** This project is not affiliated with or endorsed by Omarchy, Basecamp or 37signals.
Omarchy is their work; it is fetched from their repository at build time and is not copied here.

Status: an experiment that works on the author's machine. The numbers below are measurements, with
their dates, not promises.

## What it is, exactly

| Part | What runs |
| --- | --- |
| Window manager | Hyprland, unmodified, reading Omarchy's Lua configuration |
| Shell (bar, menu, notifications) | Omarchy's Quickshell shell, unmodified |
| Key bindings, themes, menus, scripts | Omarchy's files at a pinned commit |
| Terminal, browser | foot, Chromium |
| Underneath | **Debian**, not Arch: unkernel's Debian image, with Hyprland, Quickshell and foot from Debian's repositories |
| Machine | unkernel: a Linux kernel and an aarch64 processor emulator compiled to WebAssembly |

So `pacman` is not there, and Omarchy's installer has not run: its files are laid into a Debian
system. An Arch base is being looked at.

An AI coding agent, [yoyo](https://github.com/yologdev/yoyo-evolve), is in the image and can be
started in a terminal. It talks to a model through the page: the key you type stays in the tab and is
never written into the machine.

## Measured (2026-12-08, headless Chromium on an Apple-silicon Mac)

- Image file 569 MB; it is read by range, so a visit downloads what it touches: 242 MB to a ready
  desktop, 165 MB more when Chromium is opened.
- A ready desktop takes 20 to 60 seconds.
- Work inside is far slower than on the computer itself (a Python loop about 20 times, a C build
  about 55 times, measured on a lighter image of the same kind).

Making the start faster and the download smaller is what this project is for.

## Run it

Three inputs are not in this repository (too large, or someone else's project):

    npm install
    bash fetch-omarchy.sh                                       # 1. Omarchy, at the pinned commit -> vendor/omarchy
    cp ~/.cache/unkernel/<version>/debian.erofs debian-base.erofs   # 2. unkernel's Debian image (its fetchDistro("debian") downloads it)
    scripts/build-yoyo.sh v0.7.1 && cp build/yoyo yoyo.bin      # 3. yoyo, a static aarch64 binary
    docker run --rm --privileged -v $PWD:/w debian:trixie bash /w/build-image.sh   # -> desktop.erofs
    node serve.mjs                                              # http://localhost:8790

The build needs an arm64 container engine (an Apple-silicon Mac, or an arm64 Linux machine).

| Input | Pinned to |
| --- | --- |
| Omarchy | commit `48acf783dd4a13826cefbd115aec5f929a057131`, branch `quattro` (`fetch-omarchy.sh`) |
| Debian base | unkernel `v0.3.0-261202-b033dc7`, sha256 `3287d779063081d036e1e616ef0b41c601736ad46ad778ad048644a26eaa7450` |
| yoyo | yoyo-evolve tag `v0.7.1` |
| Hyprland, Quickshell, foot, Chromium | whatever Debian serves on the build day: not pinned |

`build-image.sh` writes to a temporary name and moves it into place; `-e OUT=other.erofs` builds beside
the current image and `?image=other.erofs` boots it.

`serve.mjs` listens on 127.0.0.1 only. It serves the page with the headers unkernel needs, forwards
model requests to a server of your own (`/llm-proxy`, same-origin only) and relays the machine's network
connections (`/wisp/`, same-origin only). Read it before putting it on a public address: a network relay
on the open internet needs limits this one does not have.

## Files

- `index.html`: the page. Boots the machine, starts the desktop, draws its screen, sends keys and pointer.
- `guest-start.sh`: runs inside the machine: Hyprland, Omarchy's shell, the first terminal.
- `build-image.sh`: builds the image from the three inputs.
- `llm-relay.py`: inside the machine, hands the agent's model requests to the page.
- `probe.mjs`, `measure-fetch.mjs`, `bench*.mjs`, `test-*.mjs`: headless checks and measurements (Playwright).

## Licences

This repository: MIT. It builds on unkernel (GPL-2.0 for the kernel and emulator, MIT for its
JavaScript SDK), Omarchy (MIT), Hyprland (BSD-3-Clause), Quickshell (LGPL-3.0), Debian's packages under
their own licences, and yoyo (MIT). None of them is redistributed from this repository; an image you
build contains them, and passing that image on carries their terms.
