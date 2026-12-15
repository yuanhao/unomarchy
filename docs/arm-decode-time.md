# Does repeated ARM64 decoding explain slow interactions?

**Leave cache retention alone for now.** The [event counts](arm-live-heat.md) made repeated decoding look expensive. Timing the work changes the priority. Re-decoding accounted for an estimated 1.6–2.0% of process CPU time on the slowest quarter of guest Chromium keys. The figure for Pi tasks was 0.8–1.1%. Adding another cache would also introduce code validation and invalidation work.

## Timing inside individual interactions

Each cell gives the 1-in-64 and 1-in-256 estimates, in that order. Percentages divide summed worker elapsed time estimates by process CPU time for the same windows. They are approximate cost indicators. Parallelism, preemption, and sampling prevent a direct conversion to expected user-visible speedups.

| Workload | Actions per rate | Repeat decode | All decode including repeats | Nursery reset | Repeat before correction |
| --- | ---: | ---: | ---: | ---: | ---: |
| Chromium guest search | 24 | 2.42 / 2.11% | 4.96 / 4.22% | 0.21 / 0.24% | 3.15 / 3.17% |
| Slowest guest quarter | 6 | 1.99 / 1.63% | 4.32 / 3.86% | 0.18 / 0.20% | 3.00 / 2.68% |
| Chromium cached worker control | 24 | 5.99 / 5.47% | 11.13 / 9.82% | 0.45 / 0.48% | 7.49 / 7.66% |
| Pi tasks pooled | 24 | 1.09 / 0.76% | 2.58 / 1.84% | 0.12 / 0.13% | 1.42 / 1.46% |
| Pi Git search | 6 | 1.78 / 1.16% | 4.10 / 2.12% | 0.17 / 0.15% | 2.30 / 2.47% |
| Pi SQLite | 6 | 0.91 / 0.64% | 2.33 / 1.79% | 0.10 / 0.12% | 1.18 / 1.15% |

The cached worker fixture still renders in guest Chromium. Offloading a fixed search operation reduces other work in the denominator. The larger share there deserves attention if optimizing that specific fixture. It does not show that user-installed applications would benefit from a routing table.

### Method and limitations

- Four fresh VMs per workload on Apple M2, Node 24.24.0 arm64 with JSPI, pinned e33fa0c unkernel, four vCPUs. Sampling order was 64, 256, 256, 64. Each CPU drew independent uniform gaps from 1 through twice the target period minus one. Across both rates we sampled 40,866 decodes during guest keys and 23,883 during the measured Pi tasks.
- For [Chromium](host-js-interaction.md) the window starts at key injection and ends at the expected compositor pixel, excluding the 60 ms gap. Select the three slowest guest keys separately within each boot. For [Pi](arm-live-heat.md) time each task separately after one warm-up pass. The RPC session check remains active and is excluded from task totals. There are no real logins, model calls, internet loads or physical display timings.
- The [clock](../tools/decode-clock.mjs) brackets the pinned user_mode_loop decoder from 0x22001 to 0x24240, including any old compiled member removal. The repeat category requires the same guest PC and host mapping and a missing operations marker. It does not prove that the bytes are unchanged or safe to reuse. Resets from 0x21d7f through 0x21fcb are timed every time. Lookup, subsequent execution and other invalidation work are outside these windows.
- The lab preload routes negative marker values on the pinned JIT free import to a per-worker clock. Actual nonnegative table slots are forwarded. The kernel hash and instruction bytes are checked. No addresses or instruction bodies are logged. Re-derive markers and offsets for other kernels.
- An empty timer pair immediately precedes each sampled decode. Clip both observations at 10 µs before subtracting the pooled mean empty cost per sample and multiplying by the sampling period. Raw repeat figures omit both corrections. Clipping can discard genuine slow work. Empty pairs cost 75 and 131 ns for guest keys and 79 and 174 ns for Pi, so fine differences depend on calibration. Reset time is unscaled. Worker snapshots can straddle the endpoints. Timers themselves perturb scheduling, so use separate uninstrumented runs to compare latency.

## Can earlier host optimization help?

A separate diagnostic varied V8's dynamic Wasm tiering budget across the process. This tests host optimization of Wasm, distinct from the guest ARM64 translation threshold. Node reported a default of 13 million. Four fresh stock-kernel VMs per workload used budgets of 13, 1, 1 and 13 million respectively. No timers or preload were active. The budget affects the entire runtime and is a Node launch option outside normal website control.

| Median of two boot medians | Default | Earlier | Time change |
| --- | ---: | ---: | ---: |
| Chromium guest key to pixel | 286.75 ms | 300.50 ms | +4.80% |
| Cached worker key to pixel | 119.25 ms | 120.50 ms | +1.05% |
| Pi four tasks per pass | 933.58 ms | 929.32 ms | −0.46% |
| Chromium process CPU per 24 keys | 8,818.5 ms | 9,290 ms | +5.35% |
| Pi process CPU per pass | 1,729 ms | 1,806.5 ms | +4.48% |

Pi's two paired results went in opposite directions (923 → 1,015 and 944 → 844 ms), as did guest keys (289.5 → 319.5 and 284 → 281.5 ms). No convincing gain. Retain the defaults. CPU counters include the surrounding phase, including Pi's state check. Wall times exclude that check. These small samples support screening only.

## Reproduce

From the repository root with dependencies installed and the [pinned agent pack](agent-performance.md) available, run each series on an otherwise idle machine.

```sh
lab=$(mktemp -d)
pack="$lab/pack"
bash tools/prepare-agents.sh "$pack"
bash tools/bench-decode-clock.sh "$lab/clock" "$pack"
node tools/decode-summary.mjs "$lab/clock"
bash tools/bench-host-tier.sh "$lab/host" "$pack"
node tools/host-tier-summary.mjs "$lab/host"
node --test test/decode-clock.test.mjs
```

Omit the directory argument to either summary to read the checked-in traces. Clock probes for [Chromium](benchmarks/decode-clock-keys.jsonl) and [Pi](benchmarks/decode-clock-pi.jsonl). Host tier runs for [Chromium](benchmarks/host-tier-keys.jsonl) and [Pi](benchmarks/host-tier-pi.jsonl).
