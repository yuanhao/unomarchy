# ARM64 translation reuse and generated code measurements

[Direct Zig emitter build and benchmarks](arm-emitter.md)

14 December 2026 · [Runtime measurements](runtime-performance.md) · [Earlier engine work](arm-execution.md)

## Decision

Keep the stock engine. This branch contains a runnable experiment for the kwemu ARM64-to-Wasm translator. It requires a dedicated benchmark process with an explicit preload. Desktop, relay, installed packages, kernel image and user sessions are unchanged.

## Why a module cache is unlikely to help this workload

In one fresh four-vCPU guest Chromium run, record a worker ID, length and SHA-256 for each generated function module. The run includes Chromium launch, two scrolls and three script invocations. Group by digest, then by worker and digest. [Trace summary](arm-stack-trace.json) counts each occurrence after the first.

| Scope | Repeat modules out of 1,247 | Repeat bytes out of 12,761,522 |
| --- | ---: | ---: |
| Within a worker | 4 | 6,415 (0.05%) |
| Across all workers including local repeats | 116 | 208,147 (1.63%) |

These figures bound exact byte reuse in this run with unlimited retention. They do not measure compile-time savings, existing engine deduplication, similar blocks with different embedded constants or repeated sessions. A module cache would still require binding each instance to the correct memory and table. No persistent code cache was introduced. Trace I/O is excluded from all timing comparisons.

## What changed inside the translator

The [laboratory pass](../tools/arm-stack.mjs) recognizes the single-function shared-memory Wasm format and decodes instruction boundaries. It handles variable-width immediates, branch tables, SIMD literals and the atomic poll used here. Unrecognized formats or instructions keep the original bytes. No guest memory checks, interrupt polls or slot ownership rules are removed.

1. Replace adjacent local.set and local.get of the same single-byte index with local.tee. This preserves the local and leaves the value on the operand stack.
2. Keep the newly computed guest virtual address on the stack while computing its translation lookaside buffer index. Read the CPU base after the mask and before the wrapping addition. Swapping the two independent inputs preserves the entry address. Tag checks and slow exits stay in place.

On a separate sample of 219 distinct generated modules over 800 bytes from the instruction suite, 212 changed. All 219 validated. There were 8,982 ordinary folds and 11,535 address folds. Size fell from 2,755,623 to 2,714,589 bytes (1.49%). These are static occurrences, with no weighting for the number of times a block runs.

The [worker preload](../tools/stack-worker.mjs) intercepts synchronous module construction in disposable Node workers. It includes a copy and a decoding pass in the measured cost. The first attempt modified only the SDK loader, missing the embedded data-URL workers. Those preliminary timings were discarded. The replacement emits a marker on the first successful rewrite per worker. The runner requires that marker for candidate runs. No worker override runs on the website.

## Application comparison

Each column is a fresh VM on the same Apple M2, Node 24.7.0 and arch-next.erofs image. The [application suite](../tools/bench-apps.mjs) uses four vCPUs and 2 GiB. Workload order reverses in the second pair except Chromium, which stays last. Cells are wall milliseconds unless marked. The script runs after Chromium reaches its local barrier. Totals exclude Chromium launch. The other tool workloads include process invocation. CPU and compile counters are summed across phases and can overlap wall time.

| Workload | Stock A | Pass A | Pass B | Stock B |
| --- | ---: | ---: | ---: | ---: |
| Shell sort | 848 | 882 | 757 | 800 |
| Git grep | 101 | 92 | 89 | 79 |
| Vim edit | 912 | 790 | 865 | 762 |
| SQLite | 897 | 871 | 890 | 827 |
| Python | 895 | 955 | 1146 | 991 |
| gzip | 383 | 402 | 372 | 358 |
| Image operation | 2801 | 2435 | 2527 | 2449 |
| Chromium launch, excluded | 4975 | 4830 | 4475 | 4949 |
| Chromium script | 5586 | 5745 | 5330 | 5937 |
| Combined wall ms | 12423 | 12172 | 11976 | 12203 |
| Combined process CPU ms | 30013 | 30211 | 29979 | 29905 |
| Combined JIT ms | 803 | 998 | 1017 | 755 |
| Translation count | 836 | 985 | 1034 | 899 |

Across pairs, mean summed wall time fell from 12,313 to 12,074 ms (1.94%). CPU rose 0.45%. JIT time rose 29.3%, with 16.4% more translations. Adaptive compilation and host scheduling can both change the mix. There is no basis to assign all additional time to the decoder. Python and gzip regressed in both pairs. Chromium script time changed direction. Two pairs on a shared machine provide weak evidence for any small improvement.

## Instruction and browser cross-checks

The 12 instruction loops check register and memory results. Each cell below is the median of rounds 1–3 after round 0 in nanoseconds per group of guest operations. Each round measures 8,000,096 groups. Loops can be simplified by the host optimizer. These values do not predict general instruction throughput.

| Loop | Stock A | Pass A | Pass B | Stock B |
| --- | ---: | ---: | ---: | ---: |
| nop | 0.051 | 0.049 | 0.051 | 0.048 |
| move | 0.053 | 0.050 | 0.051 | 0.048 |
| add | 0.066 | 0.063 | 0.065 | 0.064 |
| xor | 0.329 | 0.320 | 0.367 | 0.319 |
| multiply | 0.973 | 0.974 | 1.004 | 0.919 |
| load | 0.591 | 0.563 | 0.602 | 0.518 |
| store | 0.770 | 0.754 | 0.801 | 0.731 |
| loadPair | 0.688 | 0.673 | 0.713 | 0.596 |
| storePair | 0.855 | 0.822 | 0.874 | 0.808 |
| branch | 0.097 | 0.095 | 0.096 | 0.089 |
| compareBranch | 0.229 | 0.220 | 0.231 | 0.270 |
| vectorAdd | 0.650 | 0.625 | 0.658 | 0.627 |

The separate [live Chromium fixture](runtime-performance.md) runs in a 1 GiB guest with stock scheduling. Scroll values are p95 callback gaps, excluding physical input and presentation. Script times sum the timed sections of each invocation after one warm-up. All four runs reached both expected scroll positions and passed the script checksums.

| Run | Scroll down / up, ms | Warm scripts, ms |
| --- | ---: | ---: |
| Stock A | 50.1 / 16.7 | 1140, 871 |
| Pass A | 50.0 / 16.7 | 920, 876 |
| Pass B | 33.4 / 16.8 | 1111, 1155 |
| Stock B | 49.9 / 16.7 | 1226, 1203 |

Mean warm script time fell from 1110 to 1015.5 ms (8.5%) with a lower mean in each pair. The broader Chromium script benchmark changed direction between pairs. Load and store loops also changed direction. This is a promising result for one fixture. There is no demonstrated general browser or desktop gain. No visible host session or coding agent was benchmarked in this round.

119 Node checks and two Python renderer checks passed. The new tests exercise wraparound, local reuse, immediate bytes resembling opcodes, control boundaries, high local indices and unsupported layouts.

## Direct emitter candidate

[arm-stack-emitter.patch](../tools/arm-stack-emitter.patch) targets unkernel e33fa0cd7c874eda0f3d586eb58832b14ccea7b1. It generates shorter sequences directly from Zig without a JavaScript decoder or module copy. The emitter records the end of the last one-byte local write and can replace its opcode only at an immediately adjacent matching read. Reading the CPU base after the index exposes that opportunity for virtual addresses. This version can affect other module formats and the size budget for region formation. Its performance and correctness require separate testing.

The patch passed git apply --check against the pinned source extracted into a temporary directory. The initial experiment lacked Zig. See the subsequent [direct build and results](arm-emitter.md). None of the timing data uses that patch. Before adoption, run the upstream JIT differential tests, rebuild the pinned SMP kernel, compare translated regions, and repeat app, agent and visible desktop tests. Watch for changes in region growth, translation counts and tail latency. Reject a default change if Python or gzip continues to regress.

## Reproduction

Use Node 24 with JSPI and this repository's pinned dependencies and arch-next.erofs. Run on an idle host. Each output directory must be new. For the recorded dataset the application suite ran first, then the family and live Chromium suites. The combined runner can also interleave all three by omitting the two environment switches.

```sh
out=$(mktemp -d)
UNO_JIT_TRACE="$out/trace" node --experimental-wasm-jspi --import ./tools/stack-worker.mjs tools/bench-live-chromium.mjs 20
node tools/stack-summary.mjs --trace "$out/trace"
APPS_ONLY=1 bash tools/bench-stack.sh "$out/apps"
SKIP_APPS=1 bash tools/bench-stack.sh "$out/loops"
node tools/stack-summary.mjs "$out/loops" "$out/apps" > "$out/results.jsonl"
node --test test/arm-stack.test.mjs
```

[Raw runs](arm-stack.jsonl) include checked output timings, host busy samples for application phases, per-phase translation counters, loop group counts, frame summaries and script checksums. Trace mode records only digest, size and worker. The separate module inspection used local generated bytecode that is excluded from the repository. No user browsing data, model requests or external pages were needed.
