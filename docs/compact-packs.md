# Compact desktop and app downloads

The browser reads a small fraction of the Arch disk at startup. The existing
fast desktop pack groups those reads in 256 KiB chunks. Two optional siblings
use 64 KiB chunks so a read at one location pulls in less surrounding data.
The smaller chunks mean more reads. Measure both latency and total bytes before
enabling either option.

## Build and try locally

Use the repository's normal dependencies and Playwright Chromium. Choose a
local Arch image and keep its packs beside it. The recorder opens fresh
browser contexts, disables guest networking and skips browser warmup. Its
built-in development server listens on loopback. It replaces the selected
compact packs after a successful recording. It leaves the original image
and the full, fast and browser packs alone.

```sh
node tools/make-compact-packs.mjs arch-next.erofs
IMAGE=arch-next.erofs COMPACT_PACK=1 SOLO_PACK=1 node serve.mjs
```

Append `compact` or `solo` to the build command to record just one pack.
Visit `/desktop`, `/app/terminal`, `/app/vim` and `/app/python`. Use a fresh
browser profile for a cold test. Repeat in the same profile to check the cache.

| Setting | File alongside the disk | What the recorder opens |
|---|---|---|
| `COMPACT_PACK=1` | `arch-next.compact.pack` | Desktop, wallpaper, icons, terminal, menu, keybindings and themes |
| `SOLO_PACK=1` | `arch-next.solo.pack` | Terminal, Vim and Python prompts in three disposable guests |

The standalone pack is one shared download. It contains selected blocks of
the same read-only Linux disk. Each session has its own new writable state.
Without this setting an app requests individual disk ranges. A page controlled
by a previous desktop worker requests an update so that opening a single
app does not accidentally start the 330 MiB full desktop pack.

The service worker keeps 4 MiB cache segments for every mode. A desktop
rollback can reuse an already complete compact pack. An upgrade can reuse a
complete 256 KiB pack too. Standalone sessions can use an existing desktop
pack, but desktop sessions never assume an app pack contains enough for a
desktop launch. Missing blocks still come from the original image. The
read-only image URL and the saved desktop's data disk stay the same.

## Verify the change

```sh
node --test test/compact-pack.test.mjs test/encoded-pack.test.mjs test/stream-pack.test.mjs
HARDWARE_GPU=1 node tools/bench-compact-packs.mjs arch-next.erofs
```

The benchmark requires the original `.fast.pack` and both new packs. It
measures the regular and compact desktop twice in reversed order, starting with
a fresh browser context per variant and repeating in the same context. It then
opens all three apps from a fresh context. It checks which packs arrived and
reports image body bytes, additional range bytes and timings in milliseconds.
Omit `HARDWARE_GPU=1` for the bundled headless browser.

## Deployment controls

Both flags default to off. The existing deployment script checks the selected
pack files before a full upload. The two options are independent. If the
deployment uses `BROTLI_PACKS=1`, it prepares compressed representations for
these objects too. Keep each sidecar paired with the image it was recorded
against. A page-only deployment must only enable flags for packs already
present on the server. An unavailable pack falls back to on-demand ranges.

Disable either flag to return new clients to the previous delivery path.
Previously saved read-only packs can still supply matching chunks. Recheck
real edge responses, interactive latency and device compatibility before
making any of the new modes the default.

## Local evidence, 30 December 2026

Two paired runs on one Apple silicon Mac used headless Chrome with the same
Arch image, the same desktop startup path and the updated worker. We alternated
regular, compact, compact and regular. Each run opened a new browser context,
then reopened the page once in that context. The guest was temporary, without
internet or Chromium warmup. These delivery tests isolated the pack changes
from the new onboarding interface.

| Measure | Regular desktop | Compact desktop |
|---|---:|---:|
| Cold desktop ready, seconds | 7.939, 7.391 | 6.972, 6.714 |
| Repeat desktop ready, seconds | 7.236, 6.520 | 7.549, 7.174 |
| Pack alone, bytes | 191,892,352 | 140,845,476 |
| Additional cold image reads, bytes | 15,204,352 and 14,680,064 | 786,432 and 262,144 |
| Additional repeat image reads, bytes | 0 and 0 | 0 and 262,144 |

Ready measures the desktop script's start through its ready signal. Byte counts
include image response bodies through wallpaper, icons and the first terminal
window plus a 500 ms settling period. They exclude the web runtime and other
assets. The median cold image transfer fell from 206.83 MB to 141.37 MB, a
31.65% reduction. The local median cold ready time fell from 7.67 to 6.84
seconds, while repeat visits rose from 6.88 to 7.36 seconds. Two observations
per option on one Mac are insufficient to establish a speed advantage. Smaller
requests trade bandwidth for more local work.

In a separate app test, a single 51,711,076-byte shared pack was enough to open
all three prompts with no additional image downloads. The terminal opened
first, followed by Vim and Python in the same context. Guest files were
independent between those sessions. These tests used uncompressed
packs over loopback. A new recording can select a slightly different set of
chunks, and transfer savings will vary with network conditions and workload.
