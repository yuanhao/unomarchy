# Performance experiments, 15 December 2026

The largest measured improvement was in cold starts. The service worker now
answers reads from a partially downloaded boot pack. Precompressing the pack
reduces the transfer further. The renderer, CPU count, kernel package and
scheduler keep their existing defaults.

Measurements used Apple M2, native Node 24.24.0 and headless Chrome 159.0.8154.59
with ANGLE Metal. The base was `a8bf474`. Runs used disposable guests and local
files with no guest network. Host load varied substantially, especially during
the desktop experiment. See [measurements](track2-results.json) for the individual
runs and [reproduction](#reproduction) for the workloads.

## Cold starts

The pack stores 256 KiB chunks in 4 MiB cache segments. The old reader advanced
its progress counter as soon as a chunk arrived. A range request could see
the counter, miss the unfinished segment in Cache Storage and fetch the bytes
again. The new reader can serve a complete chunk from the segment being filled.
It publishes the persistent index only after receiving the entire pack.

| Python cold start, four trials per variant | Median to result | Median transfer | Extra image requests |
| --- | ---: | ---: | ---: |
| Previous reader | 9.44 s | 25.61 MB | 8–10 |
| Streaming reader | 7.52 s | 20.89 MB | 0 |
| Streaming reader with Brotli pack | 6.11 s | 15.12 MB | 0 |

All four streaming runs beat all four old-reader runs. The median fell 20%
with the reader alone and 35% with both changes. These small sample sizes
support a local result only. With the smaller SQLite image the entire pack
arrived before demand caught up. There were no duplicate requests in either
version and the reader medians were effectively tied (3.47 vs 3.49 seconds).
The two compressed SQLite runs took 3.11 and 3.12 seconds, compared with
3.52 and 3.56 seconds for the old reader in that same block.

The test server shared a 25 Mbit/s budget across responses and delayed each
response by 40 ms. Each trial started in a fresh browser context. Time runs
from navigation through a checked command result. The initial local trace
recorded which blocks the application needed. Transfer counts are response
body bytes. The paired reader comparisons use the same Brotli-compressed
runtime, image, chunk order and guest command in each block. The test images
are small ARM64 application filesystems, separate from the desktop image.

The desktop's fast pack shrank from 191,892,352 to 152,924,963 bytes, and its
browser pack from 188,746,576 to 148,877,852 bytes. They are requested at
different times. These are file sizes only. A desktop boot time cannot be
deduced from their sum.

A separate Chrome check read every chunk of the desktop fast pack twice,
including the final partial image chunk. All 732 chunks matched the source
image by SHA-256 on both visits. The local server sent the pack once and
served zero additional GETs for the image. This check covers cache delivery
on page reload. It does not reboot the desktop or restart the browser.

### Rollout

The reader works with current packs. The optional `BROTLI_PACKS=1` deployment
setting builds a second representation keyed by the original pack digest.
Use it on an image upload before enabling it on a page-only deployment.
Keep the original objects for byte ranges, unsupported clients and rollback.
With the setting off the Worker uses the originals. No live deployment was
performed. Verify a real edge response, its decoded digest and fallback before
enabling broadly. The Worker uses Cloudflare's
[manual encoding mode](https://developers.cloudflare.com/workers/runtime-apis/response/)
for already compressed bytes.

## Desktop frame trace

The guest Chromium fixture filters 16,000 rows, validates the query and count,
then changes a color marker. The host samples that marker once per new image.
This measures keydown to an observable canvas pixel. It includes probe overhead
and cannot measure physical display timing. Resolve and submit times are host
calls and exclude deferred GPU completion.

One completed 2-vCPU, 2 GiB stress run verified all 24 keys. The key-to-canvas
p50/p95/p99 were 935/2,148/2,301 ms. The host was swapping heavily. Earlier
attempts at 4 vCPUs and smaller memory configurations timed out. These timings
are unsuitable for release comparisons. The useful observation is the shape
of the work. All 56 typing and 81 scrolling commits reported the full
1,257 × 747 buffer. Median resolve was 0.40 and 0.44 ms, respectively. The
headless window presenter used Canvas 2D for the GPU images. The trace
recorded 55 long tasks during typing and eight during scrolling. This leaves
the time before resolve and host stalls as priorities for profiling.

## Presentation pacing and partial updates

An isolated hardware WebGL test used the pinned window presenter's source
in a test page. Each variant closed the bitmap after upload. The paced variant
scheduled one draw per animation frame and retained all uploads, including
partial updates. No guest buffer release waited for a draw. The crop variant
received a synthetic 160 × 96 bitmap at a changing offset in a 1,024 × 720
texture. The test compared every final pixel with a reference after each run.

Across two passes with three commits per refresh, pacing reduced 216 draws to
72. The p95 refresh interval stayed at about 16.7 ms. At one commit per
refresh both paths drew 72 times. Reusing the texture and uploading only
the tile cut submitted pixels by 97.9% in the synthetic case. The real trace
contained no such tiles. This test does not include subregion extraction by
the guest renderer. Keep the existing presenter until a real workload shows
an end-to-end gain.

## ARM64 engine and workload scheduling

Two complete SDK and kernel packages ran the same verified recursive SQLite
sum on two guest CPUs. Four fresh boots per package ran in ABBA BAAB order.
Each boot warmed up and then executed five 50,000-row sums. Median elapsed
time was 196.25 ms on `e33fa0c` and 185.75 ms on `8c60aa6`. The latter lost
two of four adjacent pairs. Keep the pin. The latest published package checked
predated [the upstream JIT change](https://github.com/pithings/unkernel/pull/323).
This comparison cannot establish that change's impact.

On each boot, two background lanes shared 32 checked jobs while the foreground
issued 16 smaller queries in bursts. The adaptive policy held the second lane
during a foreground query and for the next 45 ms. The short policy resumed
as soon as the query returned. Running queries always finished.

| Policy across both SDKs | Foreground p50 | p95 | p99 | Median background completion |
| --- | ---: | ---: | ---: | ---: |
| Fixed | 9.50 ms | 17.2 ms | 19.8 ms | 751 ms |
| Short | 9.65 ms | 19.8 ms | 38.1 ms | 755 ms |
| Adaptive | 5.75 ms | 15.7 ms | 22.2 ms | 958 ms |

The 45 ms pause helped typical foreground requests, but background completion
took 28% longer. On the pinned SDK alone p95 rose from 15.9 to 17.0 ms.
The number of foreground requests overlapping background work also varied.
These are guest command timings. No desktop scheduling change shipped.

## Reproduction

Use the repository dependencies and local, trusted EROFS images. The small
test images need the unkernel guest init and the named command. No images or
alternate SDKs are bundled. Set `CANDIDATE` to an extracted, complete
`unkernel@0.3.0-261211-8c60aa6` package. Set `PYTHON_IMAGE` and `SQLITE_IMAGE`
to the application images. Run one guest at a time.

```sh
export HARDWARE_GPU=1
node --test test/stream-pack.test.mjs test/encoded-pack.test.mjs
IMG=arch-next.erofs node test/fast-pack.test.mjs
node tools/bench-present.mjs
p=node_modules/unkernel
node --experimental-wasm-jspi tools/bench-execution.mjs "$SQLITE_IMAGE" \
  "$p" "$CANDIDATE" "$CANDIDATE" "$p" "$CANDIDATE" "$p" "$p" "$CANDIDATE"

export OLD_SW=$(mktemp)
git show a8bf474:site/sw.js > "$OLD_SW"
node tools/bench-app-boot.mjs "$PYTHON_IMAGE" "python3 -c 'import json;print(sum(range(101)))'" 5050
node tools/bench-app-boot.mjs "$SQLITE_IMAGE" 'sqlite3 :memory: "select 19+23"' 42
```

Use `PACK_ONLY=1` for the fresh trace and pack-only repeats. `RUNS` defaults to
two passes, reversing the variant order on the second pass. The small image
runner holds the image and pack in memory. For desktop diagnostics start
`IMAGE=arch-next.erofs PORT=19186 node serve.mjs` and run
`HARDWARE_GPU=1 PORT=19186 node tools/bench-frames.mjs` in another terminal.
The test injects measurement hooks only on its own page.
