# unomarchy

**Try [Omarchy](https://omarchy.org) in a browser tab.** Open the page and you are in Omarchy: Hyprland with
Omarchy's own shell, key bindings, themes, menus and scripts, running in a Linux machine inside the tab.
Nothing to install, nothing to sign up for.

It is for trying Omarchy and learning its keys before you install it.

> **Unofficial.** Not affiliated with, endorsed by or supported by Omarchy, its author or 37signals.
> **Not an Omarchy install.** Underneath is Arch Linux ARM with Omarchy's own package repository and its
> `omarchy` package (with one local patch, for speed: `patches/`), so `pacman` and Omarchy's commands work; Omarchy's installer did not run
> and there is no systemd session. `about.html` says exactly what is inside.

## How it works

- [unkernel](https://github.com/pithings/unkernel) runs Linux compiled to WebAssembly in the tab, with a
  processor, a GPU (WebGL) and a network card.
- The system image (`build-arch.sh`) is Arch Linux ARM set up with Omarchy's own `pacman.conf`, with
  the `omarchy` package (which brings Hyprland, Quickshell and the rest), foot and Omarchy's Chromium.
  A lighter Debian image (`build-image.sh`: unkernel's Debian plus Omarchy's files at a pinned commit)
  is kept as an alternative; `docs/measurements.md` compares the two.
- The page (`index.html`, `app.mjs`) boots it, draws its screen on a canvas and sends it your keyboard,
  pointer and clipboard. It has no settings for AI: agents are set up inside the desktop, by you, and
  talk to their providers over the machine's own network. [yoyo](https://github.com/yologdev/yoyo-evolve)
  is installed as one of them (in the launcher, or `yoyo` in a terminal).
- A service worker (`sw.js`) fetches what a start needs in one stream (the boot pack,
  `tools/make-pack.mjs`) and keeps it in the browser, so a return visit downloads nothing.
- The web from inside goes through a relay (`deploy/relay/`) that opens the machine's TCP connections.
  It admits only this page's visitors after a human check, limits each one, and refuses mail ports and
  private addresses.

## Keys

Omarchy's SUPER key is **Option/Alt** here by default, because browsers keep Cmd/Win shortcuts for
themselves. The `⋯` button (bottom right) switches SUPER to Cmd/Win, enters fullscreen (where the browser
hands over almost every key), keeps or wipes the machine.

## Run it locally

Needs Node 22+, Docker (to build the image) and a Chromium-based browser, Firefox or Safari with JSPI.

    npm install
    bash fetch-omarchy.sh                                   # Omarchy at the pinned commit -> vendor/omarchy
    bash scripts/build-yoyo.sh                              # yoyo.bin (a static aarch64 build), optional
    docker run --rm --privileged --platform linux/arm64 -v $PWD:/w debian:trixie bash /w/build-arch.sh   # arch.erofs; needs 6 GB free
    node tools/make-pack.mjs                                # arch.pack, from a recorded start
    node tools/bench.mjs                                    # how it responds: key to pixel, opens, frames
    node serve.mjs                                          # http://localhost:8790

`serve.mjs` answers on localhost only and serves only the page's files.

The Debian image instead: `node tools/fetch-base.mjs`, the same `docker run` with `build-image.sh`,
`node tools/make-pack.mjs desktop.erofs`, then open `/?image=desktop.erofs`.

## Test

    node --test test/relay.test.mjs      # the relay's admission rules
    node test/desktop.test.mjs           # the page end to end in a headless browser (about 4 minutes)
    node test/return.test.mjs            # return visits and the browser download next to nothing

## Deploy (Cloudflare)

    npx wrangler login
    bash deploy/deploy.sh

This uploads the image and its boot pack to R2 (bucket `unomarchy-images`), deploys the Worker with the
page, and builds the relay as a container. It needs a Workers Paid plan (containers). Then set the human
check, or the relay admits anyone (within its limits):

    # create a Turnstile widget for your hostname in the Cloudflare dashboard, then
    npx wrangler secret put TURNSTILE_SITEKEY -c deploy/wrangler.jsonc
    npx wrangler secret put TURNSTILE_SECRET  -c deploy/wrangler.jsonc

Limits are in `deploy/relay/relay.mjs` (`LIMITS`); override them with a `RELAY_LIMITS` variable holding
JSON such as `{"MAX_MB_PER_HOUR":"500"}`.

## Measurements

See `docs/measurements.md`. They are dated and say how they were taken.

## Licences

unomarchy's own files are MIT (`LICENSE`). The image contains other people's work under their own
licences; `about.html` lists them and says how to get the source of every package in it.
