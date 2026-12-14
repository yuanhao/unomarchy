# Unomarchy performance tuning log

[Adaptive host execution, DOM reuse and isolation results](host-js-adaptive.md)

[Performance roadmap and acceptance criteria](performance-roadmap.md)

[Running selected JavaScript work on the host](host-javascript.md)

[ARM64 browser trials](alternative-browsers.md) · [Live sites and Ladybird Wasm](ladybird-live.md)

[Interaction measurements](interaction-performance.md) · [Engine comparison](engine-comparison.md)

[Desktop runtime](desktop-runtime.md) · [Hybrid execution in Pi](hybrid-pi.md) · [Upstream performance review](upstream-performance.md)

[Running selected Linux jobs as WebAssembly](bulk-performance.md)

[Direct Zig emitter build and benchmarks](arm-emitter.md)

[ARM64 translation reuse and generated code measurements](arm-stack.md)

[Runtime responsiveness, desktop redraws and live workloads](runtime-performance.md)

[Resuming Pi and Python from VM snapshots](app-snapshots.md)

[ARM64 register addressing and agent profiles](arm-registers.md)

[ARM64 compilation thresholds and vector execution](arm-execution.md)

[Coding agents, local trial and startup measurements](agent-performance.md)

[Phases 4–9 and early Web startup](browser-pipeline.md) · [Browser settings](browser-options.md)

14 December 2026 · Local feature branch `feature/browser-performance-p0-p3` · baseline `5e2e44e`

**Keep the adaptive JIT and automatic CPU policy.** Six virtual CPUs are
worth trying for longer Chromium sessions on an eight-core M2. A prepared
window helps people who launch Chromium well after boot. Unomarchy Web
can avoid guest execution entirely on pages that permit embedding.

This is the decision record. [Browser performance](browser-performance.md)
contains commands, prerequisites, failure cases and full tables.
[Earlier measurements](measurements.md) cover boot, the rest of the OS
and experiments on heavy websites. These branch results do not describe
a deployed release.

## Where to start

For **system-wide performance**, start with the [Linux app comparison](app-performance.md).
It covers shell pipelines, Git, Vim, SQLite, Python, gzip, ImageMagick,
Chromium launch and sustained renderer work. Use it alongside the
desktop tests before changing an emulator default. It includes
[ARM instruction timings](app-performance.md#arm-instruction-family-timings)
and [commands to repeat the suite](app-performance.md#reproduction).


Use [browser options](browser-options.md) to choose settings and
[local relay setup](local-relay.md) to reproduce an online guest.
The sections below retain the original experiments in sequence.
Later measurements can narrow earlier recommendations.

| Symptom or goal | Evidence and decision |
| --- | --- |
| Slow first launch | [Boot and launch](#what-we-tried) and [standby](#testing-the-100-target--14-december-2026). Standby moves work earlier. A 52 ms focus switch after preparation does not measure a fresh launch. |
| Slow return to a site | [History and prerender](#chromium-history-and-speculative-navigation). Eligible history returns can already reuse a page. Do not promise this for arbitrary links. |
| Choppy scrolling | [CPU and scale together](#cpu-count-and-render-scale-together). A smaller viewport reversed the earlier 70% result. Start at automatic CPUs and full scale. |
| Connected but no page | [TCP and QUIC](#tcp-only-relay-and-chromium-quic) and [media requests](renderer-media.csv). Distinguish a relay handshake from guest DNS, HTTP and actual playable bytes. |
| Apparent crash | [Disk retries](#short-image-server-interruptions) and [30-minute run](#thirty-minute-result-and-decision). Check guest OOM, renderer errors and live window state separately. The original crash remains unexplained. |
| Video plays before page controls appear | [Startup profile](#where-startup-time-went). Script accounted for 63.4% of observed renderer task time. [V8 tiering](#v8-tiering-screen) helped a synthetic workload. Keep Sparkplug opt-in. |
| Video stops | [Two-minute controls](#can-playback-continue-after-the-first-minute). The native video and a controlled guest stream continued. Guest YouTube still failed. Neither control isolates the live service, profile or relay. |
| Emulator bottleneck | [Module reuse](jit-reuse.csv), [register addresses](#arm64-interpreter-register-addresses--14-december-2026), [translation policy](#independent-headless-comparison) and [handler dispatch](#direct-handler-dispatch). The graphical comparison did not support changing the adaptive JIT. |

**How to read the numbers.** Only compare rows within the same
experiment. A Linux command finishing, a window title changing, controls
responding and a video playing continuously have different finish lines.
The raw files linked in each section retain rejected runs where possible.
For the latest ARM work see [reproduction commands](#repeat-the-arm-tests).

## What we tried

| Change and revision | Evidence | Decision |
|---|---|---|
| Separate fast desktop pack trace, coalesce requests and read partial segments (`fb25738`, `b961839`) | Experimental pack cut extra range requests from 159 to 39 but grew the browser transfer from 180 to 275 MiB. Window time went from 47.16 to 49.06 s in single runs. | Keep streaming and fallback tests. Rebuild a matching pack before rollout. Do not publish the hand-built trace. |
| Coordinate prefetch, socket readiness and foreground launch (`378e3a2`) | A socket can appear before a usable window. A foreground launch can race the background process. | Keep the resource checks and launch coordination. No isolated speedup established. Disable with `warm=0`. |
| Reduce theme polling and redundant canvas writes, allow fractional scale (`03ea9e3`) | Desktop, terminal, Chromium and tiling passed an 85% smoke check. No controlled latency result. | Keep normal resolution. Compare `render=85` at high DPI and verify text and pointer alignment. |
| Delay launcher metadata (`d394475`) | Five paired headless runs. Median browser command fell from 11.02 to 10.41 s while all work rose from 11.02 to 11.74 s. Layout regressed. | Keep `deferLauncher=1` optional. Opening the grid releases pending work. |
| [Standby](standby-runs.csv) on workspace 9 (`8e78349`) | After a 65 s wait, median request to focus fell from 30.60 s to 52 ms. Internal page title took 42.16 vs 9.40 s. One background attempt timed out. | Opt in with `standby=1&keep=0&warm=1` on a disposable desktop. This moves work earlier. It costs memory and cannot accelerate ongoing page scripts. |
| [Unomarchy Web](native-rendering.csv) (`b06a02d`, `b6ff2df`) | Five loads per path. Guest vs host medians were 3,325 vs 44 ms for layout and 247 vs 26 ms for two callbacks after a key. | Optional host tile via `native=1`. Linux remains the initial default. Host networking, site embedding restrictions and isolated storage change compatibility. |
| [CPU sweep](cpu-sweep.csv) (`4c9d01e`) | One CPU timed out, two took 125 s for the fixture. Four vs six averaged 72.27 vs 60.46 s after launch but desktop boot rose from 29.78 to 36.92 s. Eight varied across repeats. | Offer six and eight manually. Leave Automatic capped at four. |
| [ARM execution profile](scroll-profile.jsonl) and [earlier compilation](jit-scroll.csv) (`2246878`) | Decoded execution accounted for 992/1,232 user samples. Forcing the base threshold raised launch compile time from 2.85 to 5.31 CPU-aggregated seconds. Mean per-pass p95 was 171.7 vs 172.6 ms. | Reject earlier compilation as a default. Profile repeated work before changing cache size. |

## How to investigate a slowdown

1. **Fix the comparison.** Record revision, image and pack identity, unkernel
   version, browser, viewport, DPI, GPU, guest RAM and CPU count. Use
   disposable disks. Keep the tab visible and alternate run order. Separate
   cold boots, warm launches, cached returns and steady scrolling.
2. **Locate the delay.** Run `tools/bench-browser.mjs` for desktop readiness,
   window creation, fixture completion, keyboard response, guest memory and
   transfers. Compare service worker on/off to isolate I/O. Track any
   Untitled window or timeout even when other runs finish.
3. **Isolate CPU work.** Run `tools/profile-guest.mjs` without the desktop
   for process, file and instruction-offset samples. For a live window use
   [the scroll profiler](browser-performance.md#reproduce-the-scroll-profile).
   Check user/kernel/idle samples, missed ticks, dropped records, execution
   tier, compilation cost and per-CPU balance. A sample at a library offset
   does not establish its caller. JIT time sums work across CPUs.
4. **Validate without instrumentation.** Compare identical workloads with
   profiling off. Confirm checksum 59628255, row height for the same setup,
   scroll endpoints and interval count. The ordinary fixture has 90
   intervals. The gated test has four passes of 120. Keep their results
   separate. GPU image counts and animation callbacks cannot verify paint.
5. **Protect features.** Exercise launch and private windows, app grid,
   workspace switching, keyboard input, display scaling, lock/unlock,
   network fallback and persistent-disk return where relevant. Report
   missing coverage. Keep changes optional when a gain shifts work to
   startup, loses compatibility or disappears on repeat.

## Regression checks

For changes to ARM execution, run the [application suite](app-performance.md#reproduction)
in addition to graphical tests. `node --test test/app-performance.test.mjs`
validates the recorded data. It does not rerun the VMs.

Run from the project root with Node 24, dependencies and the arch-next
pack files installed.

```sh
PACK_PREFIX=arch-next node --test test/browser-performance.test.mjs test/native.test.mjs test/standby.test.mjs test/relay.test.mjs test/sw-stream.test.mjs test/cpu-sweep.test.mjs test/scroll-profile.test.mjs
```

For each new experiment add the hypothesis, controls, raw observations,
failure count, feature checks, tradeoffs, decision and rollback here.

## Exact JIT module reuse · 14 December 2026

**Decision — defer the shared module cache.** The previous experiment
found frequent decoded execution. Reusing compiled modules can save
construction work on exact repeats, but does not by itself turn decoded
blocks into compiled blocks. We tested the size of that opportunity.

[Raw counters](jit-reuse.csv) cover one foreground guest per CPU count
in Chrome, arch-next, 2 GiB guest RAM, host viewport 1107 × 1108 at DPR 2.
Each ran through desktop boot, Chromium launch, layout and four scroll
passes. The earlier threshold comparison used a separate setup. Do not
attribute differences between the two experiments to this instrumentation.

| Cumulative through last pass | 4 vCPUs | 6 vCPUs |
|---|---:|---:|
| Successful module installations | 6,068 | 4,396 |
| Unique byte sequences | 5,285 | 3,773 |
| Repeat on a worker that already saw those bytes | 274 | 127 |
| First use on another worker | 509 | 496 |
| Repeat share by count | 12.90% | 14.17% |
| Repeat share by generated byte volume | 2.19% | 2.37% |
| All compilation during active scroll passes, summed over CPUs | 209 ms | 86 ms |
| Active scroll passes, elapsed time | 12,348 ms | 12,768 ms |

The last two rows cover active passes only. Compilation includes generation
of host modules, instantiation, first call and tracer overhead. It can run
concurrently across CPUs. It is not a measured wall-clock saving. Even
the summed cost for all installations is small beside scrolling time.
The tests do not quantify future repeat rates between sessions, actual
engine-internal caching or savings on unrelated workloads.

### Reproduce and interpret

Start one fresh server and use one diagnostic tab. Use the same command
with a new port if testing concurrently. The regular desktop loads the
unmodified worker.

```sh
JIT_REUSE=1 SCROLL_PROBE=1 PORT=19061 IMAGE=arch-next.erofs node serve.mjs
```

Open the following URL, then change only `cpus=4` to `cpus=6` when the
first run finishes. Stop the server to disable the probe.

```text
http://127.0.0.1:19061/scroll-test?cpus=4&keep=0&sw=0&net=0&warm=0&idle=0&native=0
```

The pinned revision gives each guest CPU its own worker. The test copies
the generated bytes used to construct each successful module into a
local BroadcastChannel. The receiver groups by length, then compares
every byte. It keeps one copy per unique module in tab memory and emits
only aggregate counters. The 128 MiB input cap bounds the experiment.
Use only the disposable local fixture. No compiled instance, memory,
function table or module bytes are saved or reused.

Check that each trace shows the requested worker count. Each snapshot
must agree with both unkernel's installed module count and byte counter.
The first occurrence is unique. An exact repeat on a new worker counts
once as cross-worker. Further repeats on that worker count as local.
This does not identify which guest thread moved or why a block was freed.

The CSV columns from modules through crossBytes are cumulative. The
launch row is the pre-launch baseline. The loaded row ends at the page
title. Active counters are deltas within each measured phase, excluding
inter-pass waits, so they can differ from adjacent cumulative differences.
All eight passes returned 120 intervals and checksum 59628255, alternating
between 2904 and 0 CSS pixels. No active phase reported failed or refused
compiles. Neither run was hidden.

**Follow-up proposal.** Use an unkernel statistics build to count decoded
ARM opcodes and exits from compiled code during slow vs fast scrolls.
Rank the repeated operations before modifying instruction translation.
Preserve the current build as control and rerun without tracing.

## Multicore decoded operation counts · 14 December 2026

**Finding.** Across four passes the emulator dispatched 966,646,034
decoded operations. A 64-bit load with immediate offset ranked first in
every pass. [Selected counters by phase](dispatch-counts.csv) include
the total across all 90 handlers. The diagnostic page prints every
observed handler.

| Handler | Scroll dispatches | Share |
|---|---:|---:|
| ldr64_i | 96,583,017 | 9.99% |
| add_i | 76,288,700 | 7.89% |
| mov | 62,423,353 | 6.46% |
| bcond_x | 60,533,847 | 6.26% |
| movi | 56,754,577 | 5.87% |
| cbz_x | 52,219,184 | 5.40% |

One four-CPU foreground run completed in Chrome with arch-next, disposable
disk, 2 GiB RAM and the standard offline scroll fixture. The two downward
passes took 10.50 and 17.29 seconds with 401.7 and 253.6 million dispatches
respectively. Both reached 2,904 pixels and both return passes reached
zero. All four recorded 120 intervals and checksum 59628255. The slower
downward pass did less decoded work. Frequency alone cannot explain its
delay. The counters cover all guest processes and exclude instructions
executed within compiled blocks. A dispatch may represent multiple ARM
instructions or an internal control operation. No timing comparison with
an uninstrumented engine is implied.

### Reproduce

```sh
JIT_DISPATCH=1 SCROLL_PROBE=1 PORT=19063 IMAGE=arch-next.erofs node serve.mjs
```

Open the URL below in a foreground Chrome tab with WebAssembly multi-memory
support. Use one tab per server. The first attempt to transfer counter
pages directly failed during startup. The working version requests numeric
snapshots from the workers and requires one response per guest CPU.
Requests are asynchronous, so CPU boundaries can differ slightly.

```text
http://127.0.0.1:19063/scroll-test?cpus=4&keep=0&sw=0&net=0&warm=0&idle=0&native=0
```

The upstream stats target builds a uniprocessor kernel. The local host
lacked Zig and patched wasm-ld and denied Docker socket access. Instead
`tools/dispatch-counters.mjs` reconstructs the pinned SMP module with
unkernel's own loader, verifies its SHA-256 and checks the exact dispatch
signature in user_mode_loop. It adds one 64 KiB counter memory per CPU
and increments a 64-bit counter immediately before the decoded handler
switch. Handler order comes from src/a64/ops.zig at e33fa0c. The new
module must pass WebAssembly validation before serving. Only the local
diagnostic route uses it. Stop the server to remove it. On dependency
upgrades recheck the handler enumeration, worker hooks and dispatch
location before changing any pinned values.

**Decision.** Leave the engine unchanged. Next measure time in the load
handler's fast and slow memory paths alongside scheduling gaps and exits
from compiled execution. This counter build cannot measure those exits.

## Immediate loads and CPU worker delays · 14 December 2026

**Finding.** Of 93 million decoded 64-bit loads with immediate offsets,
98.66% used the existing fast path. Worker delays coincided with some
long gaps in image delivery. Neither result identifies a single cause.

[Load and timing data](load-paths.csv) from one foreground run in Chrome
on the M2, host 1391 × 1057 at DPR 2, four virtual CPUs, 2 GiB RAM,
arch-next. Use the same JIT_DISPATCH command and URL as above. The
instrumentation adds four counters immediately before the scalar load
helpers in user_mode_loop. The guard checks each call signature in the
pinned binary. An unsuccessful readFast check can mean a missing read
translation or a page boundary. It does not imply a Linux page fault.

| Load width | Decoded immediate loads during scrolling | Slow calls | Slow share |
|---|---:|---:|---:|
| 8 | 21,826,837 | 250,674 | 1.15% |
| 16 | 3,407,846 | 30,456 | 0.89% |
| 32 | 31,956,007 | 339,043 | 1.06% |
| 64 | 93,036,400 | 1,249,760 | 1.34% |

Only immediate scalar loads were counted here. The other addressing
modes, pair loads, stores and JIT machine code have separate paths. A
low incidence does not establish a low total time cost. The next step
for memory profiling would be measuring time spent inside the helper.

### Timing method and limits

During each active pass, a 25 ms timer in every virtual CPU worker records
service gaps of at least 100 ms. The host timestamps resolved desktop GPU
images with the same monotonic time origin. For each interval between
images we count workers with a service gap overlapping by at least 50 ms.
The CSV splits image intervals at 100 ms. Any means at least one worker
matched and All means every worker matched somewhere in the interval.
These events need not be simultaneous.

- 35 of 69 long intervals overlapped at least one worker delay and 10
  overlapped delays on all four workers.
- 12 of 439 shorter intervals overlapped at least one delay. Intervals
  shorter than 50 ms cannot match, so this is not a causal comparison.
- A busy worker, a suspended worker and host scheduling can all delay
  timers. Image deliveries include the entire desktop and may precede
  presentation. The four passes had 120 guest intervals each, checksum
  59628255, and the expected alternating scroll endpoints.
- Excluded one earlier backgrounded attempt. Guest wall-clock callbacks
  did not consistently align with the host in that attempt, so the final
  probe compares host image timestamps against host worker timers only.

Keep the existing load handler. There is no measured benefit from
changing the TLB or the guest scheduler in these observations.

## Rendering fewer pixels on high-DPI screens · 14 December 2026

**Decision.** Offer Render scale in Options. Keep Full resolution as
the default. On a high-DPI desktop try 70% for scrolling and return to
Full resolution if text looks soft or controls misalign. This changes
the requested output density for Linux applications, including Chromium.
It does not change ARM translation or accelerate the host Web tile.
A 1× floor applies. Apps may ignore the request.

[All foreground passes](render-scale.csv) used the same local M2,
host Chrome at 1391 × 1057 and DPR 2, four virtual CPUs, arch-next,
2 GiB RAM and fresh disposable guests. Run the scroll server without
JIT_DISPATCH, JIT_REUSE or profile. Append each render value in order
and reload for a repeated value.

```sh
SCROLL_PROBE=1 PORT=19067 IMAGE=arch-next.erofs node serve.mjs
```

```text
http://127.0.0.1:19067/scroll-test?cpus=4&keep=0&sw=0&net=0&warm=0&idle=0&native=0&render=70
```

| Run order | Render scale | Request to loaded title | Four active scroll passes |
|---|---:|---:|---:|
| 1 | 70% | 46.13 s | 22.50 s |
| 2 | 100% | 45.11 s | 34.93 s |
| 3 | 100% | 50.11 s | 44.30 s |
| 4 | 70% | 46.68 s | 30.13 s |

Mean total active scroll time fell from 39.615 to 26.311 seconds (33.6%).
The median of the eight per-pass median intervals changed only from
34.1 to 33.3 ms. The median of per-pass p95 values fell from 133.45
to 106.45 ms. One pass in each full-resolution run exceeded 16 seconds.
These stalls strongly influence the overall result. Two runs per arm
cannot establish a general speedup or a change in startup latency.

The initial relative-scroll control and a 70% attempt that failed the
endpoint assertion were excluded. The gated fixture now uses absolute
positions to avoid cumulative fractional rounding. The earlier load-path
trace used the original relative fixture at full resolution. A subsequent
70% attempt was backgrounded and replaced. All 16 retained passes had
120 intervals, checksum 59628255, and endpoints within one CSS pixel of
2904 or zero. Chromium reported DPR 2.375 vs 1.6625 and document height
37053 vs 37293. The text layout therefore differed slightly. Treat this
as a comparison of two user-facing settings. The CSV's imageMs column
sums host image resolution durations and may include overlapping work.

Verified all three reduced-scale choices produce matching desktop links.
Selecting Full resolution removes the override. Only 70% and full
resolution were timed in this comparison. Test other devices and apps
before considering a different default.

## CPU count and render scale together

Keep Automatic and Full resolution as defaults. On this 1107 × 1052
Chrome viewport at host DPR 2, four CPUs at full resolution completed
four scroll passes fastest in both rounds. The earlier larger viewport
favored reduced resolution. Two runs per configuration on one machine
cannot predict the crossover or isolate the effect of host load.

| CPUs | Scale | First round (s) | Reverse round (s) |
|---|---|---:|---:|
| 4 | 100% | 9.042 | 9.081 |
| 4 | 70% | 19.249 | 16.008 |
| 6 | 100% | 16.956 | 17.893 |
| 6 | 70% | 15.104 | 16.988 |

[Raw timings](combined-settings.csv) include slow starts. Run 7 took
38.2 s to reach the desktop and another 40.7 s from Chromium launch to
the loaded signal. Scroll totals exclude startup and inter-pass pauses.
All eight runs reported foreground status at each sample. Each pass
verified 120 intervals, checksum 59628255 and a final position within
one CSS pixel of 2904 or zero. A 1107 × 1108 pilot was excluded.

Run with the local image and dependencies available.

```sh
SCROLL_PROBE=1 PORT=19069 IMAGE=arch-next.erofs node serve.mjs
```

Open `http://127.0.0.1:19069/scroll-test?keep=0&sw=0&net=0&warm=0&idle=0&native=0&cpus=4&render=100`.
Change cpus and render in table order, then reverse order. Keep the tab
visible and window size fixed. Use [the options guide](browser-options.md)
for everyday testing.

### Can we restore sharp text after scrolling?

Replace `&render=100` with `&transitions=1` on a high-DPI host. The
local probe parks Chromium at scrollY 2904 and changes Wayland output
scale twice in each direction, waiting 900 ms between samples. Times
include two guest animation callbacks, title delivery and host polling
every 40 ms. They measure acknowledgment, not physical display latency.

| Requested scale | Guest DPR | Height (CSS px) | Row at (32, 32) | Acknowledgment (ms) |
|---|---:|---:|---:|---:|
| Initial 2× | 2.375 | 37053 | 158 | — |
| 1.4× | 1.6625 | 37293 | 157 | 1444 |
| 2× | 2.375 | 37053 | 158 | 1192 |
| 1.4× | 1.6625 | 37293 | 157 | 1155 |
| 2× | 2.375 | 37053 | 158 | 2555 |

Even with scrollY stable within 0.07 px, the visible row changed both
times. Keep live switching confined to the probe. For a future experiment,
test compositor-side reuse of unchanged pixels while keeping guest density
fixed. Check input latency and stale frames before enabling it.

## ARM64 interpreter register addresses · 14 December 2026

The [dispatch counts](dispatch-counts.csv) put loads, adds and moves
among the most frequent operations. They share an address calculation
for slots in the emulated register file. Can reducing its arithmetic
width improve Chromium without changing Linux or the browser?

[Experimental kernel generator](../tools/arm-slots.mjs) derives the SMP
binary from unkernel 0.3.0-261208-e33fa0c, checks its SHA-256, changes
only function 240 in memory and validates the result. The application
never imports this tool. Discard the experiment on an unkernel upgrade
until the instructions and offsets have been reviewed again.

The original computes the low 32 bits of
`base + ((word >>> shift) & 2040)` in 64-bit arithmetic. The candidate
truncates both inputs first and uses Wasm i32 operations. Mask 2040
selects bits 3 through 10 after the shift. Shifts 5, 13 and 21 use
only the low word (63, 58 and 40 sites respectively). Shift 29 needs
upper bits so both sites remain unchanged. Addition wraps modulo 2³²
in either version. Each replacement adds one byte of Wasm. Host JITs
may already optimize the original expression.

[Equivalence test](../test/arm-slots.test.mjs) executes both Wasm
sequences for 256 slot values, three shifts, two surrounding bit
patterns and five base addresses including overflow. It checks all
7,680 comparisons, the rewrite counts, preservation of the input and
rejection of a modified kernel. This is a focused check, not full OS
compatibility coverage.

### Reproduce

From the repository root with dependencies installed and arch-next.erofs
available, run on Node 24.7.0 with JSPI enabled.

```sh
node --test test/arm-slots.test.mjs
node --experimental-wasm-jspi tools/bench-arm.mjs 4 > /tmp/arm-slots.jsonl
```

[Harness](../tools/bench-arm.mjs) and [raw trials](arm-slots.jsonl).
Each pair alternates which variant goes first. Every trial starts
a fresh four-vCPU guest with 2 GiB RAM on an Apple M2. Both variants
use extracted SMP bytes and the default JIT settings. The three
`cpu` samples time separate Python invocations including shell and
interpreter startup, each verifying checksum 739441442944. The
`ms` measurement starts after those invocations and covers the entire
headless Chromium command through DOM dump and exit. The page measures
`js` for 200,000 square roots and `dom` for creating and laying out
2,000 rows. These guest measurements are included in the command
duration. All timings are milliseconds. No external URL, network relay,
Wayland desktop or host browser is involved. These trials cannot
establish a scrolling or input latency improvement.

### Decision

**Keep the stock kernel.** Every trial returned JS checksum 59628255
and height 36000. For each pair compute 100 × (candidate / stock − 1),
using the middle of the three Python times per guest. Positive means
slower. The final column is the median of four unrounded percentages.

| Workload | Pair 1 | Pair 2 | Pair 3 | Pair 4 | Median change |
|---|---:|---:|---:|---:|---:|
| Python | +3.8% | +24.1% | +1.2% | +8.6% | +6.2% |
| Chromium command | +12.8% | +10.5% | −29.4% | −7.5% | +1.5% |
| Page JavaScript | +89.1% | −28.2% | −35.5% | +12.9% | −7.6% |
| DOM and layout | +110.1% | +9.6% | −50.0% | −15.2% | −2.8% |

Comparing pooled Chromium medians alone (18.29 s stock, 17.42 s
candidate) would suggest a win. The candidate lost twice and won
twice, with stock times ranging from 10.94 to 26.53 seconds.
Four noisy pairs give no reliable evidence of a Chromium speedup.
Python was slower in all four pairs. No application changes warranted.

For a larger interpreter experiment, first sample adjacent handler
pairs per CPU during scrolling. Look for recurrent straight-line
sequences where a fused handler could skip an entire dispatch. Check
fault state and instruction accounting against the original before
timing any such change. Single-handler counts cannot predict how
often a particular pair occurs.

## Testing the 100× target · 14 December 2026

**No 100× improvement in general Linux Chromium execution.** The one
operation with evidence above that threshold is switching focus to a
window prepared in the background. [Earlier foreground tests](browser-performance.md#chromium-standby-on-an-unused-workspace)
measured 30.60 s vs 52 ms from demand to focus, approximately 588×.
The same tests measured 42.16 s vs 9.40 s to observe the version page
title, about 4.5×. The tests allowed 65 seconds for preparation. The
window could still take 43.75 seconds to show its target title if the
request arrived too soon.

The [options page](browser-options.md#background-preparation) now
exposes standby. An underline on workspace 9 identifies an unclaimed
Chromium new tab. This reuses the same eligibility check as the
shortcut. The control leaves storage choices intact and clears if the
user selects Quiet, persistent storage, wipe or less than 2 GB. No new
browser flag or network request is enabled by default. The timing data
predate the UI change. New tests cover the options logic and workspace
state, without an end-to-end graphical rerun.

### How many dispatches could fusion remove?

[Pair counts](arm-pairs.csv) span a single headless guest Chromium
launch, load of the 2,000-row local fixture and process exit. The
[Node profiler](../tools/bench-pairs.mjs) snapshots separate 64-bit
counters for all four CPU workers before and after the command. Each
worker exposes just its diagnostic memory to the profiler. Rows index
the previous handler and columns the next, with a stride of 128.
The first edge per CPU can include a predecessor outside the measured
phase. Sampling the CPUs is not simultaneous. The profiling overhead
makes this run unsuitable for comparing wall times.

Of 1,613,627,034 transitions, adds_i → bcond_x represented 42,845,647
and adds_rr → bcond_x represented 41,283,843. Fusing both could remove
at most 5.21% of observed dispatches. Even the ten most frequent pairs
covered only 15.39%. These are optimistic counts because pairs can
overlap and cross block, process, interrupt or compiled-code boundaries.
Fusion still needs to perform both operations correctly. Counts do not
measure time. Defer a general-purpose fusion rewrite.

### Chromium history and speculative navigation

Both tests use Linux Chromium running inside unkernel on an M2 with
four virtual CPUs, 2 GiB and arch-next. A Python server listens only
on the guest loopback interface. Each trial starts a fresh Chromium
profile. The page computes checksum 59628255 and builds text rows.
The tests exclude relay, physical display and desktop input delays.
The samples are exploratory. Some trials overlapped other local work.

[History trials](guest-history.jsonl) compare stock Chromium with a
control that explicitly disables BackForwardCache. Each page navigates
away and then calls history.back(). All four stock returns reported
pageshow.persisted, all four controls rebuilt. These are means of two
trials per cell. The two callback measurements begin at the same Back
request as the pageshow measurements.

| Rows | Rebuild to pageshow | Stock to pageshow | Ratio | Rebuild to two callbacks | Stock to two callbacks | Ratio |
|---|---:|---:|---:|---:|---:|---:|
| 2,000 | 1,429.5 ms | 72.5 ms | 19.7× | 1,847 ms | 99 ms | 18.7× |
| 10,000 | 6,374 ms | 70 ms | 91.1× | 7,381.5 ms | 111 ms | 66.5× |

This benefit already exists on cache-eligible pages. Memory pressure,
site behavior and navigation type can affect eligibility. No reason
to modify Chromium's memory policy emerged.

[Speculative navigation trials](guest-prerender.jsonl) used a same-origin
link with 12 seconds of dwell time. A page-authored speculation rule
prepared the destination in two of four trials. The two normal loads
took 2,168 and 2,390 ms from navigation start to two animation callbacks.
The prepared pages took 600 and 1,224 ms from activationStart. These
intervals exclude lead time and any delay before activation. They are
not click-to-paint measurements. Both modes executed the original
workload. An arbitrary external site may not support speculation.
Avoid automatic preloading of unrelated links.

### Reproduce independently

Run each command separately from the repository root with arch-next.erofs,
the pinned dependencies and Node 24.7.0. Use the profiler hook only
with the pair benchmark. The history test changes the cache flag only
inside disposable control profiles.

```sh
node --experimental-wasm-jspi --import ./tools/pair-worker.mjs tools/bench-pairs.mjs > /tmp/arm-pairs.csv
node --experimental-wasm-jspi tools/bench-history.mjs > /tmp/guest-history.jsonl
node --experimental-wasm-jspi tools/bench-prerender.mjs > /tmp/guest-prerender.jsonl
```

## TCP-only relay and Chromium QUIC

On 14 December 2026 the [local HTTPS benchmark](../tools/bench-quic.mjs)
reproduced both reported warnings. Stock Chromium generated 24 UDP
attempts, 24 refusals and 29 subsequent unknown-stream DATA warnings.
Disabling QUIC eliminated all three in this fixture. Every run opened
eight TCP streams and executed all six scripts. The original Google
requests could not be verified because the test environment could not
resolve accounts.google.com.

| Across six trials per mode | Stock | QUIC off |
|---|---:|---:|
| Total UDP attempts | 24 | 0 |
| Median six-script interval | 404 ms | 318 ms |
| Median command including launch and exit | 5,423.5 ms | 5,220 ms |

[Raw trials](guest-quic.jsonl) include one four-vCPU, 2 GiB arch-next
guest per sequence and a fresh Chromium profile per command. The first
sequence used a command-line switch. The second reversed order and
executed the flags-file block from guest-fast.sh. The first launch
in each guest was slower. These small samples support the warning
diagnosis more strongly than a general speed claim.

Run with Node 24.7.0, OpenSSL and the pinned dependencies. Collect JSON
lines separately from diagnostic messages.

```sh
node --experimental-wasm-jspi tools/bench-quic.mjs
node --experimental-wasm-jspi tools/bench-quic.mjs --config
```

The benchmark uses a loopback-only Wisp relay with a random allowed
origin and a throwaway TLS key pinned in the disposable browser.
An address token identifies the fixture. The benchmark process routes
all accepted TCP connections only to the loopback HTTPS server. The
page advertises HTTP/3 via Alt-Svc and closes each connection to
exercise retries. The script interval begins after the main response
starts parsing and ends once six sequential external scripts execute.
It excludes first connection setup, paint, input and video playback.
This deliberate connection churn differs from a typical HTTP/2 site.
Keep the [desktop switch](local-relay.md#repeated-port-443-refusals)
experimental. No change to relay restrictions or browser defaults.

## Short image server interruptions

After a Chromium crash the local image server was unreachable while
the separate relay still responded. The outer console contained failed
wda reads. After restarting the server three requested ranges matched
the local image byte for byte. Log collection could replay earlier
events. We have no crash dump tying those reads to the crash or the
slow YouTube interface.

The service worker now retries the original image range after a failed
fallback fetch on a network TypeError or HTTP 408, 502, 503 or 504.
Scheduled delays total 2.5 seconds (250, 750 and 1500 ms) plus fetch
time. Abort, permanent HTTP errors and Retry-After stop retries. This
covers connection establishment and response headers. A body interrupted
after the direct response is returned, a longer outage or a disabled
service worker can still expose a disk error to Linux. No YouTube
traffic passes through this retry logic.

Run `PACK_PREFIX=arch-next node --test test/{disk-retry,sw-stream,relay}.test.mjs`.
The retry tests simulate failures with a virtual timer. The stream
test uses local pack bytes. A live video session was left undisturbed.

## YouTube inside Linux Chromium · 14 December 2026

**Keep the current CPU, RAM and scale defaults.** In the repeat control,
the first YouTube title arrived after 17.25 seconds. The video image
changed between the 49, 60 and 71 second observations while Chromium
still showed a loading indicator. The spinner was gone at 92 seconds.
At 97 seconds, recommendations and the consent dialog were visible.
These are visual checkpoints after the launch request, not exact paint
times. A title alone substantially understates the wait for the page.
This test cannot establish smoothness, dropped frames or input latency.

[Selected samples](watch-trials.csv) from six fresh disposable sessions
on a 16 GiB Apple M2, host Chrome at DPR 2, arch-next, standalone
loopback relay on 19082. The same public watch URL was used throughout.
The original session was left open. The pilot reached the desktop in
7.39 s, showed the no-password screen and had a gap in observation.
At 185 s there were zero guest OOM kills. Dismissing that screen
showed YouTube's consent dialog. Optional cookies were rejected in
that disposable pilot only. Subsequent sessions were observed without
interacting with the site. No authentication or extra extension was used.

### One change per trial

All five subsequent trials still showed loading near 40 seconds.
The table reports the first sample after 40 seconds in each trial.
Each row except the control changes one option relative to 2 GiB,
four vCPUs, full scale and QUIC disabled. Boot precedes launch.
Mount and title are relative to the launch request, polled every 250 ms.

| Trial | Boot s | Mount s | First YouTube title s | Available MiB | TCP / UDP flows |
|---|---:|---:|---:|---:|---:|
| 4 GiB | 38.54 | 14.34 | 15.50 | 3,161 | 27 / 0 |
| Six vCPUs | 30.16 | 13.25 | 14.50 | 1,228 | 30 / 0 |
| 70% render | 38.46 | 13.77 | 15.00 | 1,344 | 29 / 0 |
| Stock QUIC | 30.46 | 15.25 | 16.25 | 1,287 | 30 / 61 |
| Repeat control | 33.68 | 15.64 | 17.25 | 1,236 | 27 / 0 |

Stock Chromium opened 61 UDP flows and unkernel logged a Wisp UDP
refusal. The other trials opened zero. The flow count is not a count
of rejected requests. Disabling QUIC reduced attempts without clearly
improving title timing. No Linux OOM kill was recorded. Even with over
3 GiB available the page was still loading. This does not rule out a
later OOM, a host failure or a renderer crash in the original session.

The results are a screening pass. There was one run per alternate
setting, in fixed order. Network, ads, consent and content varied.
Traffic and CPU cover the whole guest. CPU is the busy fraction across
all assigned CPUs since the previous sample. Commits are desktop
graphics commits. None of those counters measure decoded video frames.
A missing field in the original positional sampler made process RSS
unreliable, so it was excluded and ambiguous RX samples were omitted.
The checked-in probe uses keyed counters and drops the process scan.
It was checked with simulated samples and local HTTP routing. The live
runs used the earlier sampler temporarily appended on the local server.

### Reproduce the local probe

Set WATCH_VIDEO_ID to an 11-character public video ID in your shell.
Start a separate development server from the repo root.

```sh
WATCH_VIDEO_ID="${WATCH_VIDEO_ID:?set a public video ID}" PORT=19154 IMAGE=arch-next.erofs node serve.mjs
```

Open `http://127.0.0.1:19154/watch-probe?keep=0&native=0&idle=0&warm=0&mem=2048&cpus=4&render=100&quic=0`.
Use the built-in relay where outbound connections work. For a separate
relay follow [local setup](local-relay.md) with the matching origin.
The route is absent without the environment variable. It launches
the video on startup and writes WATCH samples to the local console.
Keep the tab visible. Omit quic=0 for stock, or vary a single option.
Use soak=1 to extend sampling from three to thirty minutes. This pass
did not verify 30-minute stability. A disappearing window can also
mean a normal close. The next measurement should distinguish time in
the renderer main thread from waits for resources at the same consent
stage before changing the emulator or compositor.

## Guest renderer and sustained playback, 2026-12-14

### Where startup time went

The [startup samples](renderer-startup.csv) cover the first 104 host
seconds after launch. This was one fresh Linux Chromium profile on an
M2 Mac with 16 GB, host Chrome at DPR 2, four virtual CPUs, 2048 MiB
guest memory, 100% render scale, QUIC disabled and the standalone relay.
No warm start, native browser or guest persistence. Boot took 24.46 s
before this interval. A Chromium window with YouTube in its title
appeared at 14.50 s. That says little about usability.

Run `node tools/renderer-summary.mjs docs/renderer-startup.csv`.
Use the guest monotonic clock for the following table. Rows represent
differences between observed counter values, excluding the gap across a
counter reset. A reset can accompany navigation or a process change.

| Guest interval (s) | Renderer tasks (s) | Script (s) | Script share | Compile (s) | Style (s) | Layout (s) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 11.718–32.422 | 19.31 | 14.99 | 77.6% | 0.17 | 1.17 | 0.43 |
| 35.795–96.921 | 57.97 | 34.03 | 58.7% | 2.30 | 3.84 | 2.17 |
| 81.830 s covered | 77.28 | 49.02 | 63.4% | 2.47 | 5.00 | 2.59 |

The attached target accumulated 72.74 s of thread time. The profiler
first saw DOMContentLoaded at 23.84 s and load at 60.59 s. These are
event receipt times, potentially delayed until the next pipe read in
this run, and can span different documents. From 60.593 to 96.921 s
the node count grew from 3,219 to 16,441 and script time increased by
18.87 s. The player appeared while the rest of the page was still busy.

Script execution is the largest measured component. Even eliminating
layout would leave almost all of the recorded work. These are Chromium
performance counters for a page target, with potential overlap and
instrumentation overhead. They do not measure other processes, network
waits or time to interaction directly. Guest V8 compilation is separate
from the host emulator's JIT counter. This run cannot predict an
end-to-end multiplier or establish the cause of the earlier crash.

### Playback checks in the first guest

Elapsed times here are measured on the host from browser launch.
Optional cookies were rejected in a disposable profile.

* The first visible playback error was present by 196 s, with no
  guest OOM kill. The player showed AV1 and Opus and an empty buffer.
* Reloading the guest page at about 232 s restored playback after a
  pre-roll. The error returned by 335 s. The Linux desktop survived.
* After another reload around 355 s, wait for the page to settle and
  select 360p instead of Auto. Playback started around 483 s. YouTube
  reported 640×360 at 30 fps, AV1, Opus and 23 dropped frames out of
  900. At playhead 47.77 s, 31 of 1,438 frames had dropped, 12.33 s
  remained buffered and the buffered range ended at 60.001 s. By host
  550 s the player showed an error and an empty buffer. This rules
  out lowering quality alone as a reliable fix in this test.

The original crash was not reproduced during these retries. Treat
window loss, renderer loss, a guest OOM kill and playback failure as
four separate outcomes. No decoder fault can be inferred from AV1
being selected. The reported network activity is instantaneous.

### What happened to the next media requests?

Two more disposable Linux guests used the same public watch page,
standalone relay and machine settings, with request accounting enabled.
The first guest continued sampling concurrently. The new windows had a
different viewport, and ad sequences and consent timing varied.
These are failure reproductions, not paired speed comparisons.

| Trial | Earlier failures | Final observed interval (host s) | Additional completed HTTP 200s | Additional data bytes | Player |
| --- | --- | --- | ---: | ---: | --- |
| [QUIC disabled](renderer-media.csv) | 6 HTTP 403 | 135.584–161.126 | 8 | 984 | Error |
| Same guest, page reloaded | 6 more HTTP 403 | 264.593–280.016 | 6 | 738 | Error |
| [Default QUIC setting](renderer-stock.csv) | 6 connection resets, no observed HTTP 403 | 172.788–203.533 | 8 | 984 | Error |

All three final intervals averaged **123 data bytes per completed
request**. In the last trial the new per-response counter also verified
all eight had at most 256 data bytes each. Earlier transfers included
megabytes. The default trial opened 126 UDP flows guest-wide. This
does not identify the transport used by any specific transfer.

The first QUIC-disabled trace showed six 403s before consent was
dismissed. Later successful transfers filled the buffer through
60.001 s. At playhead 14.83 s the player reported 45.37 s buffered.
The error appeared before a full minute played. A reload reproduced it.
The other trial reproduced the pattern without 403s. A visible player
error can occur without a Chromium media pipeline error event.

This narrows the symptom to a failure to obtain sustained playable
data even as requests complete. Tiny responses may be control messages.
We did not capture their contents, identify a server policy, attribute
them to a particular audio or video stream, or establish which layer
caused the error. The counters include pre-roll and other matching
requests in the attached target. Requests before attachment and in
other targets can be missed. Do not equate packet refusal, HTTP 403,
a player error and a renderer crash.

A separate trial on port 19154 using the built-in development relay
hit ERR_CONNECTION_RESET before loading the page. That server logged
outbound permission and DNS failures. It was excluded. Live measurements
used a temporary, query-gated copy of the development probe on the
existing standalone relay's permitted origin. That copy was removed.

### Run the diagnostics

Use the local probe setup above with the relay configured for that
origin. Append `&renderer=1&soak=1` for the renderer trial. Add
`&media=1` for the optional request counters. Remove `&quic=0` for the
default transport setting. Use `&panel=0` if the metrics cover controls.
Only the local console then displays the WATCH records. Keep the guest
visible. Record consent, ads, playhead, resolution, drops and buffered
range separately from the player's Stats for nerds. Do not equate
graphics commits with video frames or an advancing renderer counter
with successful playback. Close the temporary tab when done.

* The local server only injects the probe at /watch-probe when
  WATCH_VIDEO_ID is configured. The script requires the literal loopback
  address and keep, warm, idle and native all set to 0. No user script
  or extension is installed. The probe launches a separate guest
  Chromium profile and communicates over inherited pipes without
  opening a debugging port. Production defaults are unchanged.
* Host samples follow a five-second delay plus shell execution.
  Health counts successful samples, failed attempts, observations
  while hidden, the lowest MemAvailable in KiB, the longest observed
  sample gap in ms and distinct newer guest records. The newer
  unchangedMs field measures host time since the last update, including
  time waiting for the first update. Check it alongside errors, lost,
  targetCrashed and oom. Missing fields are unknown. Check the last
  timestamp since a stalled sampler cannot report its own final gap.
* The Python sampler polls Performance.getMetrics every three guest
  seconds initially, then every 15 after 180 s. Page and Inspector
  events are drained between polls in the current revision. Media mode
  enables Network and Media events and counts matching Googlevideo
  videoplayback requests, response codes, dataLength bytes, completions,
  selected errors and player error events. The small200 count includes
  completed HTTP 200s with zero to 256 observed data bytes. This is a
  diagnostic threshold, not a classification of good or bad playback.
  It does not retrieve bodies or save URLs, headers or error contents
  in metrics. Share only aggregate samples. Full console logs and
  process arguments can identify the selected workload.
* The host loop runs for three or thirty minutes from launch, stopping
  early on window loss. The guest profiler remains attached until the
  browser or VM exits. Always check actual sampled duration.

Offline checks from the repository root with dependencies installed,
arch-next.erofs available and Node with JSPI support:

```sh
python3 -B test/renderer_metrics_test.py
node --test test/watch-probe.test.mjs
node --experimental-wasm-jspi tools/bench-renderer.mjs
```

The offline check needs no external website. It exercises a 2,000-row
fixture in guest headless Chromium and requires a load event, nodes,
nonzero script and layout counters. A direct file launch intermittently
completed layout before the profiler attached. The smoke test now opens
a blank target first and navigates to the fixture after attachment.
The live watch trial still launches directly to preserve startup behavior.

To repeat the startup analysis, copy the one-line WATCH JSON messages
from one launch into a local file, one sample per line, in time order.
Trim at the same consent stage for each comparison. The exporter
selects numeric fields only. Keep the original logs private.

```sh
node tools/renderer-summary.mjs --csv <watch.log >startup.csv
node tools/renderer-summary.mjs startup.csv
```

### Thirty-minute result and decision

The original run reached 1,801.557 host seconds from launch. Across all
353 samples there were zero failed polls, zero hidden samples, zero OOM
kills and no observed window loss, target crash or profiler error.
There were 142 distinct advancing guest samples. The longest interval
including startup was 6.578 s. Available memory reached a low of
898,192 KiB (877 MiB) and finished at 1,181,076 KiB. Chromium still
responded to a menu click after polling ended. The [checkpoints](renderer-soak.csv)
retain every thirtieth interval plus the last sample. Most of this run
was spent on a playback error page after retries. **Uninterrupted
playback failed.** This is evidence of guest survival under this
workload only. It cannot exclude a crash during sustained decoding.

Concurrent trial windows reported an earlier session stopping while
its counters were still advancing. The normal desktop writes a shared
localStorage marker every two seconds. The local /watch-probe route now
skips reading and updating that marker. Two normal desktop tabs can
still interfere with each other's marker. Check live evidence before
classifying such a notification as a crash.

81 targeted Node tests and two Python event accounting tests passed.
Two successive offline VM smoke runs passed after correcting the
attachment race. No production transport, CPU, browser or quality
default changed. No speedup is claimed for this diagnostic work.

Next, compare the same public workload in a clean native Chromium
profile on the same connection at the same consent stage, then test
a controlled multi-minute stream through the guest relay. Measure
sustained data, buffer range and decoded frames independently. For
startup, prioritize a repeatable script-heavy fixture and compare
guest V8 time against emulator dispatch and translation costs before
changing defaults. A faster compositor alone cannot remove the
measured script work or supply missing stream data.

## Media controls and V8 tiering · 14 December 2026

### Can playback continue after the first minute?

Yes in two controls. The original guest YouTube problem remains open.

| Path | Playhead | Dropped / total | Observation |
| --- | ---: | ---: | --- |
| Native macOS Chrome, same public YouTube video | 133.21 s | 3 / 4,001 | 1080p30 AV1 and Opus, 32.35 s buffer health |
| Linux Chromium, controlled AV1 over Wisp | 120.00 s | 44 / 3,600 | Reached ended after 122.183 s, 30 requests |
| Earlier Linux Chromium, YouTube at 360p | 47.77 s checkpoint | 31 / 1,438 | Buffered to 60.001 s, subsequently showed an error |

The native trial ran in a temporary tab of the existing Chrome profile
on the same Mac. At 28.92 s the buffered range already extended to
64 s. At 88.91 s it reached 122.667 s. Native traffic did not use the
relay. Profile state, consent, ads, browser build, resolution and
transport were uncontrolled. Do not compare the frame percentages as
a matched performance benchmark. This does show the same video could
continue on this connection.

The controlled run used a separate Node-hosted unkernel VM with four
CPUs and 2 GiB and headless Linux Chromium. An isolated instance of
the repository's TCP relay reached a single ephemeral HTTPS fixture.
FFmpeg generated a four-second 640×360 30 fps AV1 test pattern without
audio. MediaSource appended thirty separately fetched, uncached copies
at four-second offsets, 424,622 bytes each (12,738,660 total). Fetches
were paced by the playhead with up to twelve seconds ahead. Five
waiting events including startup were recorded, all by 32.169 s of
playback. The trial overlapped the native test. It measures media
pipeline progress, excluding the full desktop presentation path.
It exercises neither external CDN behavior nor YouTube's adaptive
protocol. It rules out a universal one-minute limit in this tested
relay and decoder combination. It does not clear every relay path.

Reproduce in a dedicated process with the same image, Node 24, OpenSSL
and FFmpeg with libsvtav1. The test inherits the QUIC fixture's
destination restrictions and never requires LAN access.

```sh
node --experimental-wasm-jspi tools/bench-quic.mjs --media
```

The test fails if the player errors or times out, requests a different
number of clips, misses the end or reports no surviving frames. Inspect
waiting events and drops separately. The [recorded samples](media-control.jsonl)
contain guest page elapsed time and playhead in milliseconds.
A second run after cleaning up event listeners, without the native
video playing, finished in 121.693 s with 30 clip requests, three
waiting events and 9 of 3,600 frames dropped. The different host load
means the drop-count change cannot be attributed to the cleanup.

### V8 tiering screen

```sh
node --experimental-wasm-jspi tools/bench-v8.mjs
node --experimental-wasm-jspi tools/bench-v8.mjs --reverse
```

Each command boots an offline four-CPU, 2 GiB VM and launches nine
fresh-profile Chromium processes. Each setting appears once per group
of three and once in each position across the three groups. The
second invocation reverses the order. The VM's translation cache can
warm between launches. Each page verifies its result against a host
checksum. The object phase parses, filters, sorts and lowercases
strings from 4,000 rows ten times per round. The integer phase runs a
million multiply and XOR iterations. There are four rounds per page.

The baseline trial requests `--js-flags=--max-opt=1`. The eager trial
requests `--js-flags=--always-sparkplug`. These flags apply only to
each test process. We check stderr for invalid flags but do not trace
the exact tier selected per function. In the [trial records](v8-trials.jsonl),
wall is host time for launching Chromium through the end of the DOM
dump. Compile is the change in the emulator's JIT compilation counter
across the same command. It includes all guest processes and is not a
direct measurement of page V8 compilation. Objects and math sum the
individual rounded page times. All times are milliseconds.

| Median, six launches per variant | Command wall | Emulator compile | Objects | Integer | Objects + integer |
| --- | ---: | ---: | ---: | ---: | ---: |
| Stock | 6,990 | 148 | 1,134 | 758 | 1,933.5 |
| Eager Sparkplug | 6,376 | 176 | 1,103 | 447 | 1,599 |
| Baseline cap | 9,703 | 215 | 1,662.5 | 3,329.5 | 5,031.5 |

Compute each column's median separately, including the sum per trial.
Eager compilation had lower command wall time in five of six groups.
It reduced the pooled median by 8.8%, with a 17.3% drop in the combined
script median but only 2.7% in object work. The integer phase was highly
variable. Eager compilation did not reduce the median emulator compile
counter. The baseline cap regressed wall time by 38.8%. Keep normal
tiering as the default. These measurements do not show that a live
YouTube page loads 8.8% faster or that a playback error will disappear.

### Trying the local option

Compare two separate launches on the same origin. Close each test
guest before starting the next. Both are disposable. Do not save
important work in them. Append the same standalone relay parameter
to both if needed, as described in [local setup](local-relay.md).

* Control — `/desktop?keep=0&native=0&warm=0&idle=0`
* Eager — `/desktop?keep=0&native=0&warm=0&idle=0&sparkplug=1`

Only localhost and 127.0.0.1 with explicit keep=0 accept the option.
It does not replace existing JS flags. To verify inside Linux Chromium
look for the Sparkplug flag under Command Line at chrome://version.
Remove sparkplug=1 on the next boot to revert. The local watch probe
also accepts this setting. Compare time to working controls and sidebar
at matched consent stages. Record first video frame separately. Do
not adopt the option globally without several real-page comparisons.

Verification used 83 targeted Node tests and two Python tests. The
headless chrome://version DOM dump did not expose the flag in this
environment. After applying the exact guest configuration block in a
disposable VM, /proc command lines confirmed the browser and renderer
received `--js-flags=--always-sparkplug`. This checks propagation only.
The live YouTube measurements above predate this trial option.

## ARM64 translation policy and Chromium scripts · 14 December 2026

### What the emulator spends time on

The [ARM benchmark](../tools/bench-arm-jit.mjs) uses the same
[checked JavaScript page](../tools/v8-workload.mjs) as the V8 screen.
Here guest Chromium always uses stock V8. Only the emulator policy
changes. Each invocation boots a fresh four-CPU, 2 GiB arch-next VM
in Node and launches Chromium twice with separate profiles. The second
launch shares guest OS and emulator state. Both wall times include
launch, script, DOM dump and process exit. Page object and integer
timings isolate the synthetic JavaScript phases. All are in ms.

Two [profiled runs](arm-jit-profile.jsonl) requested a sample every
500,000 guest user instructions and also collected time samples.
The rows below are differences across each Chromium command, excluding
boot. Time tiers count user-mode observations in all guest processes.
The last column counts instruction samples mapped to the Chromium
binary, excluding anonymous code and libraries.

| Policy | Launch | Decoded / user | Compiled / user | Chromium / instruction samples |
| --- | --- | ---: | ---: | ---: |
| Adaptive | First | 14,715 / 23,433 | 8,522 / 23,433 | 6,326 / 7,652 |
| Adaptive | Second | 11,985 / 17,650 | 5,519 / 17,650 | 5,001 / 6,072 |
| Later | First | 14,616 / 20,774 | 6,008 / 20,774 | 4,938 / 6,003 |
| Later | Second | 12,343 / 18,065 | 5,554 / 18,065 | 4,890 / 5,983 |

Decoded execution accounted for 63–70% of sampled user time. Other
tiers account for the remainder after decoded and compiled. Sampling
missed 5,581–11,539 ticks per command, with no records dropped. These
are coarse observations. A decoded sample includes useful instruction
work, so the percentage cannot be read as removable dispatch overhead.
Different instruction counts also warn against attributing differences
in time solely to the translator. Exclude these runs from timing results.

### Screening policies

The pinned engine reads its cost hints inside CPU workers. Each test
process clears the inherited JIT overrides before VM creation. Stock
uses adaptive cost, early requests KW_JIT_COST=1 and late requests
KW_JIT_COST=2. The latter reports expensive compilation to the guest
translator. Unchained sets KW_JIT_CHAIN=0. Interpreter passes jit=false
to unkernel. None of these modifies the installed binary or guest disk.

[Initial screen](arm-jit-screen.jsonl) in order, then reverse, two
launches per VM. All checksums matched with zero failed or refused
compilations. The first adaptive pair was unusually slow (24,652 and
11,916 ms versus 8,888 and 6,694 in reverse). It is retained here but
the decision uses independent matched runs. Machine-wide hostBusy
includes background work. It was added after the first two VMs.

| Setting | Median first-launch compiles | Median second-launch object ms | Median second-launch integer ms |
| --- | ---: | ---: | ---: |
| Stock | 959 | 1,327 | 633.5 |
| Interpreter | 0 | 2,488 | 580 |
| Unchained | 951.5 | 1,342.5 | 1,542.5 |
| Late | 682.5 | 1,316 | 485.5 |
| Early | 1,367.5 | 1,314 | 1,107.5 |

These are two observations per cell. Disabling translation increased
object time, and disabling chaining increased integer time. Forcing
earlier translation roughly doubled first-launch compilation count
relative to late. The screen justified a separate test of late.

### Independent headless comparison

[Matched trials](arm-jit-matched.jsonl) cover four adjacent VM pairs,
alternating which policy goes first in the sequence shown below.
Each cell is the median across four VMs, with times in ms. Script is
the per-trial sum of object and integer work. Compile time is summed
across CPU workers and can overlap other work.

| Launch | Policy | Command wall | Page script | Compiles | Compile time |
| --- | --- | ---: | ---: | ---: | ---: |
| First | Adaptive | 9,529.5 | 2,799.5 | 1,019 | 751.5 |
| First | Late | 8,507 | 2,060 | 720.5 | 490.5 |
| Second | Adaptive | 7,130 | 1,890 | 459.5 | 294.5 |
| Second | Late | 6,585 | 1,681.5 | 406.5 | 250 |

Late reduced median first-launch wall time 10.7% and won all four
pairs. The second launch improved 7.6% by median but won only two of
four. Across the 36 unprofiled and four profiled launches there were
no failed checksums, compilation failures or refusals.

### Full desktop check

The [Chrome trials](arm-jit-web.csv) used arch-next, 4 CPUs, DPR 2 and
100% render scale. The fixture loads 2,000 rows and alternates scroll
direction for four passes with 120 intervals each. Every run reached
complete with the expected checksum, frame count and end positions.
No failed or refused compilations were reported. Exclude the first
control at a different viewport and the last two controls that went
hidden. Only the middle pair at 1107 × 1052 was matched and visible.
Load time is loaded_ms minus launch_ms. Scroll time excludes gaps.

| Policy | Request to loaded title | Launch compiles | Launch compile ms | Active scroll total | Mean of four p95 intervals |
| --- | ---: | ---: | ---: | ---: | ---: |
| Late | 56.905 s | 1,897 | 2,867 | 30.037 s | 150.6 ms |
| Adaptive | 55.536 s | 1,845 | 2,451 | 29.144 s | 108.8 ms |

**Keep adaptive compilation.** In this single foreground pair the
headless benefit disappeared. Late took 2.5% longer to load and 3.1%
longer to scroll. One pair cannot establish a regression. The
headless and graphical workloads differ in content, host runtime,
compositing and scheduling. The next comparison should run the same
script fixture under both hosts to isolate those differences. No live
website speedup follows from these results.

### Repeat the ARM tests

Run from the root with arch-next.erofs and Node 24. Use clean output
files for each run. Profiling rows cannot enter the timing summary.

```sh
for m in stock interpreter unchained late early early late unchained interpreter stock
do
  node --experimental-wasm-jspi tools/bench-arm-jit.mjs "$m" || exit 1
done >screen.jsonl
for m in stock late late stock late stock stock late
do
  node --experimental-wasm-jspi tools/bench-arm-jit.mjs "$m" || exit 1
done >matched.jsonl
node tools/arm-jit-summary.mjs matched.jsonl
node --experimental-wasm-jspi tools/bench-arm-jit.mjs stock --profile
node --experimental-wasm-jspi tools/bench-arm-jit.mjs late --profile
```

For the graphical test run each server in a separate terminal.

```sh
SCROLL_PROBE=1 JIT_COST=auto PORT=19162 IMAGE=arch-next.erofs node serve.mjs
SCROLL_PROBE=1 JIT_COST=late PORT=19163 IMAGE=arch-next.erofs node serve.mjs
```

Open `http://127.0.0.1:19162/scroll-test?cpus=4&keep=0&sw=0&net=0&warm=0&idle=0&native=0&render=100`.
Wait for complete, then repeat with port 19163 in the same foreground
tab. Preserve the viewport. The lab pins the cost hint in three worker
locations in memory and rejects an unexpected layout. Omit JIT_COST
for adaptive behavior. Stop the diagnostic servers to remove the lab
routes. The installed kernel and ordinary desktop are unchanged.

## Direct handler dispatch

**Decision on 14 December 2026.** Leave the pinned unkernel binary
alone. A change affecting every decoded dispatch produced no consistent
gain. No browser flags, relay behavior or persistent guest data changed.

### Which handlers execute most often?

[Script pairs](arm-script-pairs.csv) cover one guest Chromium command,
including startup and shutdown, with the V8 object and integer workload.
The same profiler previously measured the [layout fixture](arm-pairs.csv).
Both use four CPUs. Sum the count column grouped by the second handler
to count incoming transitions. Percentages use the sum of all counts
within that run. Timing trials below run without counters.

| Handler or sequence | Script workload | Layout workload |
| --- | ---: | ---: |
| All transitions | 1,647,866,582 | 1,613,627,034 |
| Immediate 64-bit load, ldr64_i | 8.75% | 8.65% |
| Immediate add, add_i | 8.33% | 8.18% |
| Conditional branch, bcond_x | 7.46% | 7.02% |
| Register move, mov | 6.18% | 6.17% |
| adds_i or adds_rr followed by bcond_x | 5.59% | 5.21% |
| Ten most frequent pairs | 15.49% | 15.39% |

The top two pairs repeat across both tests, but even perfect fusion
would save only one dispatch per eligible pair. Transition counts
include synthetic operations and can span unrelated blocks. They do
not measure CPU time or identify a safe fusion site. Both commands
include much of the same browser startup. For script-specific results,
measure a long-running renderer after startup with counters sampled
at page phase boundaries.

### What changed inside the test kernel?

[Direct dispatch](../tools/arm-direct.mjs) works on a private copy
of the SHA-256-checked e33fa0c SMP bundle. In user_mode_loop the
original extracts the low byte of a decoded word, subtracts one and
looks up a branch depth. Tag zero underflows to the default. The
candidate wraps to 32 bits before masking, removes the subtraction
and puts the same default at table index zero. Tags 1–89 retain their
original destinations. Higher tags still use the default. A nop
keeps subsequent offsets identical. No instruction body, guest
register, memory check or compilation threshold changes.

[Tests](../test/arm-jit.test.mjs) decode the old and new tables
independently, compare all 256 byte values, check the unchanged bytes
outside the edit and reject a different kernel. Both variants load
the SMP bytes explicitly to keep the launch paths comparable.

### Paired results

[Raw trials](arm-direct.jsonl) cover eight fresh VMs with two
fresh-profile Chromium launches each. Same JavaScript workload,
checksums, timing boundaries and memory as the ARM policy comparison.
Every launch passed with zero failed or refused compilations.

| Median across four VMs | Original | Direct | Direct wins |
| --- | ---: | ---: | ---: |
| First command wall ms | 9,162 | 9,283 | 2 of 4 |
| Second command wall ms | 7,267 | 7,449 | 1 of 4 |
| First page script ms | 2,263.5 | 2,258.5 | 2 of 4 |
| Second page script ms | 2,018 | 2,258 | 2 of 4 |

Direct took 1.3% longer by first-launch median and 2.5% longer by
second-launch median. These small samples do not establish a slowdown.
There is insufficient evidence to change the shipped emulator. The
next useful measurement is time per handler or instruction family,
separating cold Chromium setup from steady renderer activity. Avoid
ranking handlers by frequency alone.

### Reproduce the dispatch experiment

Use the repository root, pinned dependencies, Node 24 and arch-next.erofs.
Run the instrumented command separately from the timing loop. Use an
isolated shell for the loop so an error exits only the test process.

```sh
node --experimental-wasm-jspi --import ./tools/pair-worker.mjs tools/bench-pairs.mjs --v8 >script-pairs.csv
(
  set -e
  for mode in original direct direct original direct original original direct
  do
    node --experimental-wasm-jspi tools/bench-arm-jit.mjs "$mode"
  done
) >direct.jsonl
node tools/arm-jit-summary.mjs direct.jsonl
node --test test/arm-jit.test.mjs
```

Omit --v8 to reproduce the older layout workload. The direct variant
exists only for the lifetime of the test process. No rollback is needed.
