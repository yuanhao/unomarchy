<h1 align="center">unomarchy</h1>

<p align="center"><b>Omarchy, in your browser tab.</b></p>

<p align="center">
  <a href="https://unomarchy.com/desktop"><b>Start Omarchy</b></a> ·
  <a href="https://unomarchy.com/">Homepage</a> ·
  <a href="https://unomarchy.com/options.html">Build a machine</a> ·
  <a href="docs/fast-page.md">How it is built</a> ·
  <a href="https://ko-fi.com/yuanhao">Buy me a coffee</a>
</p>

What you need to try [Omarchy](https://omarchy.org):

- ~~a spare laptop~~
- ~~a USB stick and a wiped disk~~
- ~~a free afternoon~~
- ✓ a browser tab

<p align="center">
  <a href="https://unomarchy.com/desktop"><img src="site/assets/home-desktop.jpg" width="820" alt="The unomarchy desktop in a browser: Omarchy's bar on top and a terminal showing fastfetch with Omarchy 4.6, Hyprland, Tokyo Night"></a>
</p>

<p align="center"><sub>Not a video. Not a mock-up. A screenshot of the page; the GPU line is the visitor's own graphics card.</sub></p>

A real Arch Linux machine with Omarchy's desktop, started by opening a page. For fans, and for everyone
who was curious but had no machine to give it. Free, no account, nothing to install.

> **Unofficial.** Not affiliated with, endorsed by or supported by Omarchy, its author or 37signals.
> Underneath is Arch Linux ARM with Omarchy's own package repository and its `omarchy` package (with one
> local patch, in `image/patches/`). Omarchy's installer did not run and there is no systemd session.
> [`about.html`](https://unomarchy.com/about) says exactly what is inside.

## About 15 seconds

That is a first visit, from click to desktop. After that the machine is already in your browser.

| | Measured |
| --- | --- |
| First visit, ready | 13 s |
| Return visit, ready | 6 to 7 s |
| Omarchy's menu opens | 7 to 10 ms |
| A terminal opens | 0.3 s (the first one 1.2 to 1.9 s) |
| Memory used at rest | 85 MB |

One run each on an M2 with a fast connection; [`docs/measurements.md`](docs/measurements.md) has the
dates and the method for every number here.

## It is not a demo. It is the machine.

```console
~ ❯ sudo pacman -S htop
~ ❯ vim notes.md
~ ❯ omarchy-theme-set gruvbox
```

- **The real thing.** Omarchy's own programs, menus, themes, key bindings and `omarchy-*` scripts. The
  terminal is a real shell and `pacman` installs real packages.
- **Local storage.** Check the desktop’s storage indicator. A saved desktop keeps files, settings
  and installed software in this browser. Temporary sessions discard changes on reload or close.
- **Your GPU, not ours.** Programs draw on your graphics card through WebGL2. Video is decoded by the
  browser. With Vulkan on, a small language model ran at 13 to 17 tokens a second on the GPU.
- **A browser inside, yours outside.** Chromium runs in the machine; a heavy site can be handed to your
  own browser with a right click.
- **Yours to break.** System > Reset This Machine gives you a clean one.

## Pick your machine

These presets change how Omarchy starts. Saved presets use the same disk in this browser.

| Machine | Build | For |
| --- | --- | --- |
| [**Resident**](https://unomarchy.com/desktop?keep=1) | 2 GB · kept | Open your saved desktop when browser storage is available. |
| [**Ghost**](https://unomarchy.com/desktop?keep=0) | 2 GB · this visit only | Discards changes on reload or close. |
| [**Airgap**](https://unomarchy.com/desktop?keep=0&net=0) | 2 GB · this visit only · offline | Run the guest offline. The browser may cache system files. |
| [**Heavy Forge**](https://unomarchy.com/desktop?mem=4096&cpus=4&vk=1&keep=1) | 4 GB · 4 processors · Vulkan | Heavy programs and small language models. Experimental. |
| [**Silent Pocket Pencil**](https://unomarchy.com/desktop?mem=1024&gpu=0&wallpaper=0&idle=0&warm=0&keep=1) | 1 GB · no GPU · quiet | An old laptop, or a browser already full of tabs. |

There are 21 start options in the address and 144 named combinations. [Build your own](https://unomarchy.com/options.html).

## First keys

| Keys | |
| --- | --- |
| `SUPER` `SPACE` | The Omarchy menu: apps, themes, setup, install, system |
| `SUPER` `RETURN` | A terminal |
| `SUPER` `SHIFT` `RETURN` | The browser |
| `SUPER` `W` | Close the window |
| `SUPER` `1` … `5` | Switch workspace |
| `SUPER` `K` | Every key binding, searchable |

Here `SUPER` is **Alt** (Option on a Mac), because browsers keep Windows-key and Command shortcuts for
themselves. `?super=meta` switches it. On `/index.html` the `⋯` button (bottom right) does the same,
enters fullscreen (where the browser hands over almost every key), and keeps or wipes the machine.

## How it works

```mermaid
flowchart LR
  subgraph tab["Your browser tab"]
    page["The page<br/>tiling, bar, menu, panels"]
    wland["wland<br/>Wayland compositor"]
    subgraph vm["unkernel: Linux in WebAssembly"]
      apps["Real programs<br/>foot, Chromium, Vim"]
      scripts["Omarchy's own scripts<br/>and menu definitions"]
    end
  end
  apps <-->|windows| wland
  wland <--> page
  scripts <-->|"omarchy-shell, hyprctl"| page
  apps -->|OpenGL| gpu["Your GPU (WebGL2)"]
  vm -->|disk| store["Browser storage (OPFS)"]
  vm -->|TCP| relay["Relay on your computer<br/>(relay.sh)"] --> net["Internet"]
```

1. **Linux runs in the page.** [unkernel](https://unkernel.dev/) runs a real Linux kernel in WebAssembly,
   with a processor, a GPU and a network card. The image is Arch Linux ARM set up with Omarchy's own
   `pacman.conf` and its `omarchy` package (`image/build-arch.sh`).
2. **The page draws Omarchy's shell.** Running Hyprland and Omarchy's Quickshell inside an emulated
   processor works (it is still at `/index.html`), but the menu took 1.5 s to open. So the page became the
   compositor: it places the windows itself (`fast-wm.mjs`, on
   [wland](https://www.npmjs.com/package/wland)) and draws the bar, the menu, the app grid and the panels.
3. **It reads Omarchy, it does not copy it.** The menu's model and search code, the menu definitions, the
   key bindings, the theme's colours and every `omarchy-*` script are Omarchy's own files, read from the
   image at start. When those scripts call `omarchy-shell` or `hyprctl`, two small stand-ins in the
   machine pass the call to the page, which answers as the real ones would (`guest-fast.sh`).
4. **Programs are the real ones.** Everything in a window is the unmodified program, drawing through your
   graphics card.

The whole account, feature by feature, is in [`docs/fast-page.md`](docs/fast-page.md).

## Run it locally

Needs Node 22+, Docker (to build the image) and a Chromium-based browser, Firefox or Safari with JSPI.

    npm install
    bash image/fetch-omarchy.sh                                   # Omarchy at the pinned commit -> vendor/omarchy
    bash image/build-yoyo.sh                              # yoyo.bin (a static aarch64 build), optional
    docker run --rm --privileged --platform linux/arm64 -v $PWD:/w debian:trixie bash /w/image/build-arch.sh   # arch.erofs; needs 6 GB free
    node tools/make-pack.mjs                                # arch.pack, from a recorded start
    node serve.mjs                                          # http://localhost:8790

`serve.mjs` answers on localhost only and serves only the page's files. `node tools/bench.mjs` measures
how it responds (key to pixel, opens, frames).

A lighter Debian image is kept as an alternative: `node tools/fetch-base.mjs`, the same `docker run` with
`image/build-image.sh`, `node tools/make-pack.mjs desktop.erofs`, then open `/?image=desktop.erofs`.

## Try a single app or lesson

Open [Explore](http://localhost:8790/explore) on the local server. A link can start a real Linux
program on its own or take you through one task. Each visit to these links starts fresh.

| Open locally | What to try |
|---|---|
| [Vim](http://localhost:8790/app/vim) · [Terminal](http://localhost:8790/app/terminal) · [Python](http://localhost:8790/app/python) | Edit `notes.md`, try Bash or use the Python prompt. |
| [Learn](http://localhost:8790/learn) · [First steps](http://localhost:8790/play/omarchy) | Practice Omarchy shortcuts, workspaces, tiling and themes in eight lessons. |
| [Themes](http://localhost:8790/themes) · [Gruvbox in Hyprland](http://localhost:8790/hyprland/gruvbox) · [Quick preview](http://localhost:8790/try/gruvbox) | Try the theme with Omarchy’s own Quickshell, or use the faster browser interface. |

These links use the Arch image. They leave the saved desktop alone, skip the guest internet relay and
discard changes on reload or close. Sharing sends a route only. For a persistent workspace open
`/desktop` and check the storage indicator. See [playground behavior and tests](docs/playground.md),
[optional smaller downloads](docs/compact-packs.md) and [contributing a guide](docs/contributing-guides.md).

## Unomarchy Learn · Public beta

[Unomarchy Learn](https://learn.unomarchy.com/) teaches the Omarchy desktop in [eight guided lessons](https://unomarchy.com/learn). The course is free and requires no account. Start by [opening two terminals](https://unomarchy.com/learn/omarchy), then learn to focus, move and arrange windows. The [final challenge](https://unomarchy.com/learn/arrange) asks you to clear a busy workspace while keeping the original terminal open.

Each exercise starts a temporary desktop. The browser checks the window, workspace or theme state locally and remembers completed lessons. To preview both sites on your machine, run `npm run learn:local`. See [the homepage guide](docs/learn-home.md) for addresses and local verification.

- [Embed a lesson or app](docs/embedding.md) in a blog, course or portfolio. Readers can use a separate tab on ordinary sites. Compatible isolated pages also support inline Linux apps.
- [Contribute an Omarchy lesson](https://github.com/yuanhao/unomarchy/issues/new?template=lesson.yml). Describe a workflow, include a hint and add your GitHub handle for optional credit.
- [Share a theme or app](https://github.com/yuanhao/unomarchy/issues/new?template=showcase.yml) for review. Include the public project link and creator credit.
- [Check the course build](docs/contributing-guides.md) with `npm run learn:check`. The course generator uses Node and the included theme list.

## Where things are

```
lessons/   reviewed exercise sources, one JSON file per lesson
site/      what a visitor's browser is served, at the same paths
image/     how the system image is built
relay/     the relay a visitor runs on their own computer
deploy/    the Cloudflare Worker and the deploy script
tools/     the boot pack, add-ons, benchmarks, the live check
scripts/   the release script
test/      end-to-end tests
docs/      measurements, releases, the machine's page in detail
serve.mjs  the local server
```

| In `site/` | What it is |
| --- | --- |
| `home.html` | The homepage (`/`) |
| `fast.html`, `fast.mjs` | The machine's page (`/desktop`): start-up, the bar, notifications, the tray |
| `fast-wm.mjs` | The tiling window manager, with Omarchy's key bindings and animations |
| `fast-menu.mjs`, `fast-apps.mjs`, `fast-picker.mjs` | Omarchy's menu, app grid and theme picker |
| `fast-panels.mjs`, `fast-extra.mjs`, `fast-lock.mjs`, `fast-bt.mjs` | The bar's panels, the dock and emoji list, the lock screen, Bluetooth |
| `fast-unavailable.mjs` | Menu rows that cannot work in a tab, each with its reason |
| `guest-fast.sh` | What runs inside the machine at start, including the stand-ins |
| `index.html`, `app.mjs`, `guest-start.sh` | The page that runs Hyprland itself |
| `sw.js` | Keeps what a start needs in the browser (the boot pack, built by `tools/make-pack.mjs`) |
| `options.html` | The 21 start options and the machine builder |
| `internet.html` | How to connect the machine to the internet, and why |
| `about.html` | Licences and what is inside |
| `track.mjs`, `version.mjs` | Usage counts (see below) and the version |
| `keybindings.html`, `themes.html`, `themes/`, `try-omarchy*.html`, `how-it-works.html` | Pages for search, written by `node tools/build-pages.mjs`: the key bindings and themes are read from the Omarchy packages `arch.packages.txt` names (an image build writes that file), the rest is written in the tool from this README and `docs/`. It also fills the homepage's FAQ and structured data between its `seo:` markers, and writes `sitemap.xml` and `llms.txt`. Rerun it after changing Omarchy's version or the facts it quotes; a new page needs its address in `deploy/worker.mjs` (`CLEAN`) |
| `robots.txt` | Lets search engines in and names the sitemap |
| `assets/` | The homepage's font and pictures; `assets/themes/` holds the theme previews |

| In `image/` | What it is |
| --- | --- |
| `build-arch.sh` | Builds the Arch image (`arch.erofs`) |
| `build-image.sh` | Builds the lighter Debian image (`desktop.erofs`) |
| `fetch-omarchy.sh` | Fetches Omarchy at the pinned commit |
| `build-yoyo.sh` | Builds the yoyo agent installed in the image |
| `patches/`, `arch/` | The one patch to Omarchy, and the image's first process |

Built files (`*.erofs`, `*.pack`, `addon*.txz`) land at the top of the repository and are not tracked.

## Test

    node --test test/relay.test.mjs      # who the relay answers
    node --test test/{discovery,guides,compact-pack,telemetry}.test.mjs
    node test/startup.test.mjs           # opt-out and startup recovery without an image
    node test/touch-keys.test.mjs        # touch shortcuts and keyboard focus
    node test/solo.test.mjs              # three standalone Linux apps
    node test/hyprland-theme.test.mjs    # Omarchy theme on Hyprland and Quickshell
    node test/playground.test.mjs        # eight desktop lessons and one theme
    npm run learn:check                 # course content and generated pages
    node test/learn-browser.test.mjs     # sharing, progress and local event capture
    IMG=arch.erofs node test/embed-browser.test.mjs
    node test/fast.test.mjs              # the machine's page end to end
    node test/desktop.test.mjs           # the Hyprland page end to end (about 4 minutes)
    node test/return.test.mjs            # return visits download next to nothing

## Deploy (Cloudflare)

Before a release, [verify both sites and the active lesson links](docs/releases.md#releasing-new-lessons).

    npx wrangler login
    bash deploy/deploy.sh

This uploads the image and its boot pack to R2 (bucket `unomarchy-images`) and deploys the Worker with
the pages. Nothing else runs on a server: no container, no database, no secret.

## It runs on your computer. Not ours.

The machine lives in the tab. Files and settings are stored in the browser and are never uploaded. There
is no account.

On unomarchy.com, `track.mjs` sends PostHog a random browser ID, a known page path, a coarse referral
category and usage events. These include startup times, storage mode, verified lesson completions,
repeat completions and copies of known links. It omits arbitrary URL parameters, typed input and file
contents. Analytics are off locally, with Global Privacy Control or when you open a page with `?track=0`.

For embeds, the initial card view sends no analytics. An explicit launch uses a separate in-memory ID.
See [course measurements](docs/learn-analytics.md) for what the counters mean.

## The internet goes through your computer

A web page cannot open network connections of its own, so the machine needs a relay outside the browser.
unomarchy does not run one: a relay shared by everybody carries everybody's traffic and invites abuse in
other people's names. A visitor runs it on their own computer, with one command:

    curl -fsSL https://unomarchy.com/relay.sh | sh

- [`relay/relay.sh`](relay/relay.sh) finds Node.js (or fetches the official build into `~/.cache`, no
  sudo) and runs the relay.
- [`relay/relay.mjs`](relay/relay.mjs) is the relay: it listens on `127.0.0.1` only, answers only the
  unomarchy page, refuses addresses inside the visitor's network unless started with `--lan`, and keeps
  no log.
- The machine's traffic leaves from the visitor's network, as their own browser's does. None of it
  passes through unomarchy.com.

The page says how at [`/internet.html`](https://unomarchy.com/internet.html), and a notification in the
desktop points there when the machine is offline. Chromium-based browsers ask once for permission to
reach a program on the same computer; Safari does not allow it.

## What it is not

- **Not fast at heavy work.** The processor is emulated: tight loops run about 5 times slower than on the
  same computer, interpreters about 30 times. Typing and menus are instant; compiling and big websites are
  not.
- **Not an Intel machine.** It is ARM, so Steam and other Intel-only programs do not run.
- **Not a whole computer.** No Wi-Fi settings, no suspend, one screen, no systemd session.
- **Not for phones yet.** It starts there, but it is not comfortable.

## Built on

- [Omarchy](https://omarchy.org), by David Heinemeier Hansson. MIT.
- [unkernel](https://unkernel.dev/) and [wland](https://www.npmjs.com/package/wland), by Pooya Parsa.
  unomarchy would not exist without them. Thank you.
- [Arch Linux ARM](https://archlinuxarm.org/) and every package in the image, each under its own licence.

## Licence

unomarchy's own files are MIT ([`LICENSE`](LICENSE)), copyright Yuanhao Li, the same licence as Omarchy.
The image contains other people's work under their own licences; [`about.html`](https://unomarchy.com/about) lists
them and says how to get the source of every package in it. The page also serves wland's client files
(MPL-2.0 AND MIT, unmodified, from the npm package), and the image holds its relay `wlandr`, taken
unmodified from unkernel's Debian image.

If it saved you an afternoon, [a coffee](https://ko-fi.com/yuanhao) supports its development.
