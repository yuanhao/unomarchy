# Three engines under the same desktop workload

14 December 2026 · [Runtime tuning](performance-tuning.md) · [Earlier upstream review](upstream-performance.md) · [Raw samples](engine-trials.jsonl)

## Decision

Keep the existing kernel. The published upgrade improved Pi's median but increased loaded terminal tail latency and slowed the warm JavaScript workload. The locally optimized Wasm had no consistent runtime advantage. The installed SDK, lockfile, distribution and default VM settings are unchanged.

The earlier comparison examined upstream through 294f213. The published version available for this trial was 8c60aa6. It predates the December 14 translator, transfer cache and disk changes. These measurements cannot establish their benefits. Retest a full matched release containing those changes when one is available. Kernel and SDK ABI changes make mixing those builds unreliable.

## Measurements

Apple M2, Node 24.24.0 with JSPI, arch-next.erofs, four vCPUs and 1 GiB RAM. Each engine ran each of the three workloads in three fresh guests, 27 guests in total. Order rotated so every engine went first, second and third once per workload. The three observations per engine are a screen for regressions. Host contention varied and small differences are inconclusive. Absolute times from older reports using different Node builds or host loads should not be compared to this table.

| Median across three runs | Pinned e33fa0c | Published 8c60aa6 | Pinned + Binaryen |
| --- | ---: | ---: | ---: |
| Idle terminal p95, ms | 1.93 | 1.56 | 1.93 |
| Terminal p95 with four hash workers, ms | 2.09 | 6.62 | 3.30 |
| Hash throughput, MiB/s | 528.79 | 510.41 | 535.44 |
| Chromium DOM fixture, ms | 1493 | 1458 | 1569 |
| Chromium down / up callback p95, ms | 16.8 / 16.7 | 33.3 / 16.7 | 16.8 / 16.8 |
| Chromium warm JavaScript, ms | 501 | 531.5 | 525.5 |
| Pi local shell tasks, ms | 936.90 | 862.59 | 1007.42 |

[Terminal](../tools/bench-runtime.mjs) measures 80 pseudo-terminal round trips per condition. [Chromium](../tools/bench-live-chromium.mjs) checks the page checksum and both scroll endpoints, then averages two script passes after warm-up. These are headless callbacks. See [Wayland tests](interaction-performance.md) for real window resize and wheel handling. [Pi](../tools/bench-live-pi.mjs) keeps a live offline RPC session and verifies search, edit, compression with readback, and SQLite. Take the median of the three measured sums per session, excluding warm-up and the separate session identity check. No remote model requests are involved.

## Reproduction

Use a fresh scratch directory, Node 24.24.0, installed repo dependencies and PI_PACK pointing to the verified Pi pack. The full published SDK runs from an isolated directory. The trial loader checks the release and the optimized kernel digest. Only use trusted packages and source directories.

```sh
set -eu
d=$(mktemp -d)
export SDK_DIR="$d/sdk" OPT_DIR="$d/opt"
mkdir "$SDK_DIR" "$OPT_DIR"
npm install --prefix "$SDK_DIR" --ignore-scripts unkernel@0.3.0-261211-8c60aa6
npm install --prefix "$OPT_DIR" --ignore-scripts binaryen@132.0.0
node --input-type=module -e 'import {thresholdKernel} from "./tools/arm-threshold.mjs"; import {writeFileSync} from "node:fs"; writeFileSync(process.env.OPT_DIR+"/original.wasm",await thresholdKernel(131072))'
"$OPT_DIR/node_modules/.bin/wasm-opt" "$OPT_DIR/original.wasm" \
  --enable-memory64 --enable-threads --enable-simd --enable-bulk-memory \
  --enable-multivalue --enable-tail-call --enable-nontrapping-float-to-int \
  --enable-sign-ext --enable-reference-types --enable-mutable-globals \
  --enable-relaxed-simd -O3 -o "$OPT_DIR/portable.wasm"
bash tools/bench-engines.sh "$d/results"
node tools/engine-summary.mjs "$d/results"
node tools/engine-summary.mjs "$d/results" --raw > "$d/engine-trials.jsonl"
```

The first attempt using all Binaryen features yielded an unsupported import encoding. It did not enter the trials. The explicit feature set reduced unpacked size from 12,324,175 to 11,908,794 bytes. The SDK initially guessed the rewritten module needed 64-bit memory, then successfully retried with 32-bit memory. This fallback occurred before timed work. No optimized binary ships in the branch.
