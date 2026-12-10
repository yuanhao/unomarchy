# unomarchy on a real Arch base

> This is the record of the experiment that made Arch the default (2026-12-09/10). Since then the build
> was merged into the main line and three things below changed: there is one start script for both
> bases (`guest-start.sh`; `guest-start-arch.sh` and `run-arch.mjs` were not kept), the user's home is
> prepared when the image is built, and the boot pack (`tools/make-pack.mjs`) took the place of the
> unfinished `LAYOUT=1` image ordering. Current numbers are in `docs/measurements.md`.

Question: can the unomarchy page run Omarchy on Arch Linux (ARM, aarch64) instead of Debian?

**Answer: yes.** An Arch Linux ARM image boots under unkernel, `pacman` works in it (also over the
page's network), and Omarchy is installed in it from **Omarchy's own package** (`omarchy 4.6.0-1`
from `pkgs.omarchy.org`), not laid in from a git checkout. Hyprland 0.57.2, Omarchy's Quickshell
shell, foot and Omarchy's build of Chromium all come from Omarchy's repository and run.

Everything below marked *measured* was run on 2026-12-09/10 with `run-arch.mjs` (headless Chromium,
SwiftShader, a Mac). Numbers marked *not measured* say so.

## What the image is

| | Debian image (`build-image.sh`) | Arch image (`build-arch.sh`) |
| --- | --- | --- |
| Base | unkernel's Debian 13 image | Arch Linux ARM rootfs tarball (`ArchLinuxARM-aarch64-latest.tar.gz`) |
| Package manager | apt (trixie + forky mixed) | pacman, with Omarchy's own `pacman.conf` for aarch64 |
| Omarchy | files copied from a git checkout into `/usr/share/omarchy` | the `omarchy` package: same path, plus `/etc/skel`, `/usr/bin/omarchy-*`, pacman hooks |
| Hyprland / Quickshell | Debian forky's builds | Omarchy's builds (`hyprland 0.57.2-12`, `quickshell 0.3.2.r7`) |
| User config | copied at start from `config/` | already in `/home/user` from Omarchy's `/etc/skel` |
| Browser | Debian's Chromium | Omarchy's Chromium 159 (`chromium` in its repository) |
| Install more | `sudo apt-get install` | `sudo pacman -S`, from Omarchy's repository and Arch Linux ARM |

Omarchy publishes aarch64 packages itself: `vendor/omarchy/default/pacman/aarch64/pacman-stable.conf`
puts `[omarchy]` (`https://pkgs.omarchy.org/stable/aarch64`) in front of Arch Linux ARM's `core`,
`extra` and `alarm`, read through Omarchy's mirror. The build uses those two files unchanged except
for three lines (no Landlock sandbox, no download user, no disk-space check: none works in a build
chroot, and the first is not in unkernel's kernel) and a `NoExtract` line for manual pages,
documentation and translations.

## What unkernel needs from an image, and how the Arch image meets it

From unkernel's `guest/README.md` ("Adding a distro"), checked against its Debian image:

- a file system labelled `kwroot` (erofs here), aarch64 user space, `/bin/sh`;
- `/usr/local/sbin/kw-init` as PID 1: `arch/kw-init`, unkernel's Debian init with the sysv-rc and
  box64 parts taken out. It runs `/usr/lib/kw/rc`, `welcome` and `net`, and keeps `kwbox tty login`
  and `kwbox tty serve` running. Those programs are **not** in the image: unkernel lays them over it;
- `/usr/lib/kw-distro` (`arch`) and `/usr/lib/kw-image`;
- the account `user` (uid 1000) with `sudo` without a password;
- `/etc/bash.bashrc` sources `/usr/lib/kw/shrc`.

No kernel, firmware, modules or boot loader: the build removes `linux-aarch64`, every
`linux-firmware*` package and `mkinitcpio` (1.2 GB of the tarball's 2.2 GB).

## What is different at start (`guest-start-arch.sh`)

The same script as the Debian one, with three changes, each marked `Arch:` in the file:

1. **`uwsm-app` stand-in.** Omarchy starts every program through `uwsm-app -- cmd`, which asks a
   systemd user session to run it. PID 1 here is unkernel's init, so there is no systemd session; a
   three-line script in `~/.spike-bin` runs the program directly. With it Omarchy's own key bindings
   launch programs (Super+Return opened a terminal, *measured*, `shots/arch-3-keys.png`).
2. The config copy is skipped: `/etc/skel` already put it in the home directory.
3. `browser` is written at start (the Debian image has it in `/usr/local/bin`).

`index.html` picks the script by image name: `?image=arch….erofs` gets `guest-start-arch.sh`.

## Measurements

| | Debian `desktop.erofs` | Arch, first build (untrimmed) | Arch `arch.erofs`, final build |
| --- | --- | --- | --- |
| Image file | 569 MB | 1515 MB | **1208 MB** |
| Tree before packing | not measured | 3.2 GB, 401 packages | 2.6 GB, 410 packages |
| Boot to a shell | 1.7 s (one run) | 0.2 to 0.45 s (seven runs) | 0.5 s (one run) |
| "desktop started" | 22 s (one run here; 15 to 60 s before) | 10.5, 11, 13, 14, 16 s; 25 s once, with a build running beside it | 14 s (one run) |
| Image bytes sent to a ready desktop (15 to 45 s after start) | 249 MB | 346, 366, 366, 374 MB | 375 MB (one run) |
| Bar drawn | not measured here | between 18 and 43 s after pressing start | drawn at 60 s; not timed |
| Super+Return opens a terminal | not measured here | yes | yes, with Omarchy's starship prompt |
| Chromium window after `browser URL` | not measured here | about 75 s, with a build running beside it | not run again |
| `pacman -Sy` / `pacman -S tree` in the guest, over the page's network | n/a | 3.7 s / 14.3 s | not run again |

Both Arch columns are *measured*. The first build's image was deleted; `arch.erofs` is the final build
(`shots/arch-5-final.png`). The other pictures are from the first build.

What the desktop start reads (page cache of the image after start, `fincore` on
`/run/kw-lower/kw/distro`): 355 MB of file data in 2319 files; the largest are `libLLVM` (51 MB of
171), Mesa's `libgallium` (27 MB), Hyprland (14 MB), the theme's intro video (14 MB), yoyo (12 MB)
and Qt. The list is `arch/boot-files`.

**Why Arch sends more than Debian** (inferred, not proven): the same kind of desktop start, but the
image is 2.7 times larger and stock `mkfs.erofs` scatters the files a start reads across it, so each
range request brings more neighbours along. 355 MB of file data should be well under 200 MB
compressed; the page fetched 346 to 374 MB.

## Gaps

- **No systemd.** Omarchy's units (browser prewarm, provisioning, idle, portals as services) do not
  run; NetworkManager is installed but not running, so the bar's network module says so in its log
  (`quickshell.network: Could not find an available backend`). Same on Debian.
- **Not Omarchy's installer.** `install/*.sh` (hardware, boot, login, snapshots) is not run; it
  expects a machine with a boot loader. What is installed is the `omarchy` package and its
  dependencies, not the 190 packages of `install/omarchy-base.packages` (LibreOffice, Docker, Obsidian
  and so on). The build adds the few that shape the terminal (starship, eza, fzf, zoxide, bat,
  fastfetch, btop).
- **Size.** Larger than Debian in file size and in bytes sent, see above. Two things would close it:
  1. unkernel's own image layout (below), which should bring the bytes sent to about the compressed
     size of what a start reads;
  2. leaving out `llvm-libs` is not possible (Mesa links it), but the intro videos
     (`omarchy-themes-intros`, 148 MB) and Chromium (409 MB) are not read at start and cost only
     file size.
- **The bar fills late** (18 to 43 s after start). Not investigated; the Debian start has the same
  usage-collector stand-in, so the cause is elsewhere (candidates: D-Bus timeouts for NetworkManager,
  UPower, the portals).

## The boot-ordered layout (written, not verified)

unkernel's released images put everything a boot reads at the front of the image and say in a
128-byte header (`KWDISTRO`, at offset 0) how many bytes that is; the SDK fetches that prefix in one
request. It takes a `mkfs.erofs` with unkernel's patch
(`guest/tools/erofs-utils-patches/0001-…-tar-stream-order.patch`, erofs-utils 1.9.4; options
`--sort=tar --nofrag-first=N --MZ --MZ-front=N`).

`build-arch.sh` has this as `LAYOUT=1`: it builds the patched `mkfs.erofs` (*measured*: builds, says
`1.9.4`), makes a tar with the files of `arch/boot-files` first (*measured*: 2317 of 2319 found) and
runs it. **The image step did not finish**: at zstd level 15 it had used 50 CPU-minutes and 3 GB of
disk when the Mac's disk was down to 1.3 GB free, and I stopped it. So the header code and the
prefetch figure are untested. To finish it: 9 GB free, `LAYOUT=1 ZLEVEL=9` first, then check that
`dump.erofs` shows the boot files at the front and that the page's first request is one large range.
The same layout would help the Debian image.

## What changed between the two builds

The first build installed `omarchy foot mesa grim wtype wl-clipboard imagemagick gawk noto-fonts-emoji
fontconfig curl` and `chromium`. The final one also has:

- `NoExtract` for manual pages, documentation and translations;
- `pacman -Rdd maplemono-nf-cn`: sway (a dependency of `omarchy`) asks for "a font" and pacman's
  default answer is that 320 MB CJK font, even with Omarchy's own font installed first (tried: it
  did not help, so the font is removed afterwards);
- starship, eza, fzf, zoxide, bat, fastfetch, btop (from `install/omarchy-base.packages`);
- hostname `omarchy` instead of Arch Linux ARM's `alarm`.

File size went from 1515 to 1208 MB. The bytes sent to a ready desktop did not change, which fits the
explanation above: what a start reads is the same, and it is still scattered.

`FREE=1` and `BROWSER=0` were started once and stopped during the package install (the disk was
full), so they are untested to the end.

## Rebuild and run

```sh
./fetch-omarchy.sh                       # vendor/omarchy (pacman.conf and mirrorlist are read from it)
scripts/build-yoyo.sh                    # yoyo.bin
docker run --rm --privileged -v $PWD:/w debian:trixie bash /w/build-arch.sh    # -> arch.erofs, about 12 minutes (first time: + 2 GB of downloads)
PORT=8840 node serve.mjs                 # then http://localhost:8840/?image=arch.erofs
node run-arch.mjs 'pacman -Q omarchy hyprland'      # headless: boot, press start, run a command
SHOT=shots/x.png KEYS=Meta+Enter node run-arch.mjs  # a picture, after a key press
```

Build switches (environment, `-e` to docker): `STAGE=1` (Arch and unkernel's init only), `STAGE=2`
(+ Hyprland, foot, Quickshell), `BROWSER=0` (no Chromium), `FREE=1` (delete the downloads as it goes,
for a nearly full disk), `CHANNEL=edge|rc`, `OUT=name.erofs`, `LAYOUT=1`.

It needs about 6 GB free. The tree lives in Docker's disk while it builds, and that space comes off
the Mac's disk until the container ends.
