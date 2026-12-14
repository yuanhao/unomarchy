# Linux application performance and ARM64 execution

[Running selected Linux jobs as WebAssembly](bulk-performance.md)

[Runtime responsiveness, desktop redraws and live workloads](runtime-performance.md)

[Resuming Pi and Python from VM snapshots](app-snapshots.md)

[ARM64 register addressing and agent profiles](arm-registers.md)

[ARM64 compilation thresholds and vector execution](arm-execution.md)

[Coding agents, local trial and startup measurements](agent-performance.md)

14 December 2026 · Apple M2 · Node 24 with JSPI · unkernel e33fa0c ·
arch-next.erofs · four virtual CPUs · 2 GiB · disposable offline VMs

This extends the [tuning log](performance-tuning.md) beyond Chromium.
[Timing results and decision](#timing-comparison) · [Run the suite](#reproduction)

Three measurements answer different questions.

1. **Elapsed time** shows how long each checked task took. Compare
   settings within a row. Do not combine them into a single app score.
2. **Execution profiles and handler counts** show how the guest ran
   those tasks. The profiler and the counters run separately.
3. **ARM loops** time small, repeated groups of instructions. They
   isolate specific operations at the cost of realism. Multiplying
   handler counts by loop timings would give a misleading cost estimate.

## Workloads

[The driver](../tools/bench-apps.mjs) creates a deterministic corpus
of 64 files with 1,024 lines each. Git indexes it and the same lines
are concatenated for shell, editor and compression workloads.
Setup, Linux boot and file generation are outside the timed phases.

| Task | Work and completion check |
| --- | --- |
| Shell | Extract the fourth field with awk, sort and count. Verify 32 groups of 2,048 lines. |
| Git | Search the working tree for value17. Verify 2,048 matches. |
| Vim | Open 65,536 lines with no config, substitute globally, save a copy and count 2,048 edited lines. |
| SQLite | Generate 50,000 rows, index a key in memory and query it. Verify sum 12,525,000. |
| Python | Evaluate 200,000 multiply, XOR and sum iterations. Verify 739,441,442,944. |
| gzip | Compress, decompress and compare every byte with the input. |
| ImageMagick | Generate, blur and resize a 1024 × 768 gradient. Check output dimensions of 512 × 384. This does not verify pixel equality. |
| Chromium start | Launch a fresh headless profile and wait for the test page to request a gate from a guest-only loopback server. |
| Chromium script | Release that same renderer and run the [V8 workload](../tools/v8-workload.mjs) three times. Require three completion signals after matching the host checksum each time. |

Elapsed time includes shell, output checks and guest command overhead.
The browser phases include polling at 50 ms intervals. The second
phase excludes process launch but can overlap residual startup work.
These tests cover local workflows. They do not measure terminal
painting, Vim keystroke latency, graphical application windows,
persistent disk writes or public internet performance.

## Execution profiles

[Profile samples](app-profile.jsonl) cover one adaptive VM. The two
tier columns divide user-mode time observations by all user observations.
Other tiers account for the remainder. [Dispatch counts](app-counts.jsonl)
come from a separate VM using the pinned kernel counter instrument,
summed over four CPU workers. Memory share counts handler names with
ldr, str, ldp or stp prefixes. Generic is a fallback category that can
contain many operations. Neither column describes compiled blocks.

| Task | User samples | Decoded | Compiled | Dispatches (M) | Memory share | Generic share |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| shell-sort | 822 | 10.8% | 88.2% | 12.90 | 33.0% | 0.7% |
| git-search | 170 | 69.4% | 30.6% | 7.42 | 21.1% | 18.5% |
| vim-edit | 692 | 18.9% | 80.3% | 16.58 | 31.4% | 2.9% |
| sqlite | 854 | 11.7% | 87.9% | 17.33 | 40.4% | 1.5% |
| python | 983 | 26.1% | 73.1% | 21.82 | 34.5% | 0.8% |
| gzip | 376 | 15.2% | 84.6% | 7.92 | 27.4% | 3.2% |
| image | 5595 | 6.1% | 93.5% | 29.49 | 25.1% | 12.0% |
| chromium-start | 8856 | 67.5% | 31.8% | 513.78 | 29.8% | 2.9% |
| chromium-script | 12682 | 59.9% | 39.1% | 732.54 | 31.4% | 1.9% |

Use the tier shares as directional evidence. The sampler missed ticks
and the Git phase had only 170 user samples. The per-phase totals
include the guest shell, helpers and other processes active in that VM.
Workers are sampled in sequence. Profiling, counting and timing can
each change when translation happens.

The sustained Chromium phase still had 59.9% decoded user samples
after launch. The same kind of interpreter work was a much smaller
share in the Vim, database and image tests. For example, even removing
every sampled decoded operation in the image task would leave its
compiled work untouched. A change to decoded execution alone is a poor
candidate for a universal speedup.

## ARM instruction family timings

[Raw loop times](arm-family.jsonl) use guest monotonic nanoseconds.
[Guest assembly generator](../tools/arm-family.py) builds a small
shared library with the guest assembler and linker. Python calls each
function through ctypes. Each loop has 32 copies of the group, followed
by a subtract and a conditional loop branch. Warm up 16,000 iterations,
then time 250,003 iterations (8,000,096 groups). Reverse family order
every other round. Each VM runs four rounds and the VM sequence is
interpreter, adaptive, adaptive, interpreter. Values below are medians
of eight observations per setting.

| Group | Interpreter ns/group | Adaptive ns/group |
| --- | ---: | ---: |
| nop | 1.200 | 0.055 |
| register move | 2.622 | 0.054 |
| add immediate | 2.857 | 0.070 |
| register XOR | 4.326 | 0.340 |
| multiply | 4.012 | 0.979 |
| load | 3.626 | 0.621 |
| store | 3.619 | 0.776 |
| paired load | 4.021 | 0.727 |
| paired store | 3.741 | 0.867 |
| conditional branch | 3.253 | 0.094 |
| compare plus conditional branch | 8.959 | 0.225 |
| 16-lane byte vector add | 50.562 | 0.671 |

These are **effective throughput costs for repeated groups**. The
loop includes control overhead, and the translator or host engine can
fold repeated work. Very small numbers can reflect eliminated work.
The interpreter setting disables unkernel's guest-code translator.
The host still runs WebAssembly. Adaptive allows translation but does
not prove each individual iteration ran compiled. Loads and stores
reuse one hot address. Conditional branches in the body are never
taken. The compare row has two instructions. Do not extrapolate to
cache misses, branch mispredictions or cycles per physical instruction.

Vector add was the most expensive interpreted group here. The app
counter reports generic operations together. It cannot say how many
were vector adds. ImageMagick's high compiled share further weakens
the case for immediately rewriting the vector interpreter. First
separate vector arithmetic from the other generic operations and
check workloads where it stays hot outside compiled blocks.

## Timing comparison

[Elapsed times and translation counts](app-times.jsonl) cover eight
separate VMs in four pairs. Adaptive uses normal emulator settings.
Late sets KW_JIT_COST=2 for the benchmark process only. See the
[earlier policy comparison](performance-tuning.md#independent-headless-comparison).
Reverse the first seven tasks in pairs two and four. The browser
remains last to prevent its background work from affecting other apps.
Alternate which policy goes first within each workload order.
Each row reports four measurements per policy. Negative changes are
faster. Wins compare adjacent VMs within pairs. Host busy percentage
covers the entire machine. A low count of wins or a small median gap
should trigger another measurement before changing defaults.

| Task | Adaptive ms | Late ms | Change | Late wins / 4 |
| --- | ---: | ---: | ---: | ---: |
| Shell pipeline | 746.5 | 731.5 | −2.0% | 2 |
| Git search | 79.5 | 82.5 | +3.8% | 2 |
| Vim edit | 715 | 727.5 | +1.7% | 1 |
| SQLite | 797.5 | 798 | +0.1% | 2 |
| Python | 946 | 884 | −6.6% | 3 |
| gzip | 356 | 352.5 | −1.0% | 2 |
| ImageMagick | 2,299.5 | 2,298 | −0.1% | 2 |
| Chromium start | 4,516 | 4,104 | −9.1% | 3 |
| Chromium script | 5,016 | 4,901 | −2.3% | 3 |

**Decision — retain adaptive compilation.** All 72 timed phases
passed output checks without a reported compilation failure or refusal.
The two largest median improvements were Python and Chromium startup.
Neither won every pair. The Vim and Git medians moved in the opposite
direction. A 3 ms Git difference should be treated cautiously. No
setting here has demonstrated a consistent system-wide improvement.
The earlier [visible desktop comparison](performance-tuning.md#full-desktop-check)
also failed to confirm a benefit from the later threshold.

For future emulator changes, rerun these workloads with the candidate
and stock kernel. Check individual tasks for regressions and report
both process startup and sustained work. If image processing is the
target, prioritize a profile of translated loops and memory operations.
For short commands, separate process launch from the useful work by
comparing a batch of operations inside one process with repeated
invocations. For interactive apps, add input-to-visible-update tests
before making claims about responsiveness.

## Reproduction

Run in the repository root with Node 24, dependencies installed and
the arch-next image. Use a separate output directory so the original
records stay available. The family test requires Python 3, ctypes,
as and ld in the guest. The app suite requires the tools named above.
These are present in the image tested. None of these commands requires
a public relay or persistent desktop.

```sh
(
  set -e
  mkdir -p results
  family() { node --experimental-wasm-jspi tools/bench-family.mjs "$@"; }
  apps() { node --experimental-wasm-jspi tools/bench-apps.mjs "$@"; }
  for mode in --interpreter --stock --stock --interpreter
  do
    family "$mode"
  done >results/arm-family.jsonl
  node --experimental-wasm-jspi --import ./tools/pair-worker.mjs tools/bench-apps.mjs counts >results/app-counts.jsonl
  apps profile >results/app-profile.jsonl
  {
    apps time
    apps time --late
    apps time --reverse --late
    apps time --reverse
    apps time --late
    apps time
    apps time --reverse
    apps time --reverse --late
  } >results/app-times.jsonl
  node tools/app-summary.mjs results
)
```

Run `node tools/app-summary.mjs` to summarize the committed data.
Run `node --test test/app-performance.test.mjs` to check the records,
including trial order, tier totals and handler coverage. The complete
suite ran on one machine. Repeat on other hardware and measure visible
UI behavior before promoting any change.
