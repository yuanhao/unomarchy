# Chromium, relay and hardware regression results

15 December 2026 · [Candidate results](performance-results.md) · [Local comparison](http://127.0.0.1:19186/try)

## Earlier compilation in guest Chromium

The optional `keep=0&js=early` preset asks Linux Chromium 159 to use Sparkplug eagerly and lower the invocation thresholds for Maglev and TurboFan. The preset is fixed, applies across sites and leaves existing JS flags alone. Only an explicitly disposable desktop can request it. All scripts still run in guest Chromium. Saved desktops, authentication settings, the default launch and ordinary Linux programs are unchanged.

[Four boots and 16 fresh Chromium profiles](benchmarks/candidate-js.jsonl) tested the same code in both orders. Each launch ran four rounds. The table shows medians of per-launch totals in milliseconds, including the first round. Every run returned the same checksum. The last row includes startup and teardown.

| Work | Default | Earlier compilation | Faster pairs |
| --- | ---: | ---: | ---: |
| 32 searches of 16,000 rows | 500 | 394 | 8/8 |
| JSON, filtering and sorting | 691 | 685 | 3/8 |
| Integer loop | 262.5 | 232.5 | 4/8 |
| Combined timed work | 1,461.5 | 1,283 | 5/8 |
| Whole invocation | 5,235 | 4,823.5 | 6/8 |

The repeatable gain was 21.2% less time in the search computation. The integer loop varied widely with compilation timing. The mixed workload did not improve consistently enough to change defaults. Chromium flags are version-specific. Repeat the checks after an image change.

### Search input to GPU canvas

[Eight fresh desktops](benchmarks/candidate-search.jsonl) used the same 1× 1280 × 800 offline fixture with instant scrolling. The launch order was ABBA BAAB, where A used stock V8 and B used the preset. In each launch, the harness typed lake and erased it five times. Each input handler filtered the 16,000 rows and updated the 120 displayed results. A temporary copy of the page verified the query and match count before changing a colored marker. Playwright measured from browser keydown to the first animation-frame poll that found the expected pixel on the guest window canvas. The 80 ms pause after each sample was excluded.

| Key to verified pixel | Default | Earlier compilation |
| --- | ---: | ---: |
| Pooled median | 250.9 ms | 250.0 ms |
| Pooled p95 | 341.7 ms | 284.2 ms |
| Median of four launch medians | 250.9 ms | 238.7 ms |

**The slowest interactions improved more than the typical key.** Pooled p95 fell 16.8%. The pooled median moved by less than 1 ms. The median and p95 within each launch improved in all four matched pairs. The median across launches weights each desktop equally, while the pooled median uses every key together. With only four pairs, keep this experimental. Compare 03 and 05 in the [preview](http://127.0.0.1:19186/try).

The 160 samples per mode include the first key. They include input delivery, guest JavaScript, DOM work, rendering, frame polling and pixel readback. The observations cluster at frame intervals. They do not measure physical presentation, continuous burst typing or the performance of arbitrary websites. The demo served to users has no measurement marker.

## Hardware regression

[All three existing Playwright suites passed](benchmarks/candidate-gpu.txt) using the installed Chrome with hardware WebGL2 and a fresh profile. These are headless tests on one Mac. The two-hour stability run in the [earlier report](performance-results.md) used software rendering.

| Suite | Passed | Coverage |
| --- | ---: | --- |
| Page-drawn shell | 73/73 | Input, menus, resizing, crop, audio, video capabilities, OCR, saved guest and reset |
| Linux desktop | 22/22 | Hyprland, clipboard both ways, HTTPS, relay refusals, reload, wipe and error handling |
| Return visit | 7/7 | Service worker, cached images and guest identity. The repeat visit downloaded 0.0 MB of system data |

The additional [GPU check](../tools/gpu-check.html) verified the guest Chromium launcher arguments, renderer state, a known pixel and split geometry. It cycled through resize, fullscreen, empty workspace and return six times at each scale. At 1× and 2×, respectively, the desktop resolved 176 and 171 GPU images in the initial three-second window. This counts images received by the compositor. It cannot establish physical display latency, sustained frame rate or stability over hours. No real accounts were used.

All 29 focused tests passed, including validation of the recorded comparisons and checks that saved desktops ignore the preset.

## Local relay

The original development server ran under network restrictions. Its resolver returned `ENOTFOUND` and direct connections failed with `EPERM`. An unrestricted host lookup succeeded. Restarting the same development server under normal macOS networking restored HTTPS on port 19186. The Linux guest returned HTTP 200 from example.com and github.com, and its own Chromium displayed Example Domain. The relay still binds to loopback, checks origins and refuses private and loopback destinations. No custom DNS resolver, LAN access or profile changes were needed.

To diagnose a recurrence, run the server and the following checks from a terminal with normal network access. A WebSocket connection alone cannot establish that the server has internet access. The relay check visits public sites from a fresh machine. It uses no signed-in browser data.

## Reproduction

The hardware runs used an Apple M2, macOS, native ARM64 Node 24.24.0, installed Chrome 159.0.8154.59 with ANGLE Metal, Linux Chromium 159.0.8154.58 and arch-next.erofs with its matching packs and add-ons. Run from the repository root with dependencies installed. Each browser test uses a new profile. Hardware mode refuses an unidentified or software WebGL2 renderer.

```sh
# Start the local server in a separate terminal. GPU_CHECK enables the test page.
GPU_CHECK=1 IMAGE=arch-next.erofs PORT=19186 node serve.mjs

# Run each comparison alone.
export HARDWARE_GPU=1 IMG=arch-next.erofs
PORT=19186 node tools/check-relay.mjs
PORT=19186 node tools/check-gpu.mjs
node test/fast.test.mjs
node test/desktop.test.mjs
node test/return.test.mjs
node --test test/{runtime,candidate,filters,tiler,relay,resize-flow,scroll-option}.test.mjs

for repeat in 1 2; do
  node --experimental-wasm-jspi tools/bench-guest-js.mjs stock combined combined stock
  node --experimental-wasm-jspi tools/bench-guest-js.mjs combined stock stock combined
done
PORT=19186 node tools/bench-search.mjs stock combined combined stock combined stock stock combined
node tools/candidate-summary.mjs
```
