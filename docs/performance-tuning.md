# Unomarchy performance tuning log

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
