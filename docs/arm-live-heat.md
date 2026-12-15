# ARM64 promotion and decoded operation reuse in live guests

[Follow-up timing individual decodes and resets](arm-decode-time.md)

**Keep the stock kernel.** The [short-block hypothesis](arm-promotion.md) did not translate into better interaction latency. Earlier compilation made the browser slower. Rebalancing operation storage reduced repeated decoding, but neither workload showed a consistent latency win from that change.

## Timing results

Times in milliseconds. Lower is better. Each row has its own matched stock control.

| Change | Workload | Stock | Candidate | Change in time |
| --- | --- | ---: | ---: | ---: |
| Earlier compilation | Chromium guest key to pixel | 279.75 | 305.25 | +9.1% |
| Earlier compilation | Chromium worker control | 123.25 | 123.50 | +0.2% |
| Earlier compilation | Pi task sequence | 989.91 | 1002.88 | +1.3% |
| Larger nursery | Chromium guest key to pixel | 285.25 | 287.50 | +0.8% |
| Larger nursery | Chromium worker control | 120.50 | 117.25 | −2.7% |
| Larger nursery | Pi task sequence | 952.03 | 907.42 | −4.7% |

Earlier promotion increased Chromium compilations by 15.4%. Both guest comparisons slowed down (281 → 298.5 and 278.5 → 312 ms). With the larger nursery Pi improved in one pair (1022 → 823 ms) and regressed in the other (882 → 992 ms). Its median CPU time rose 4.6%. The apparent Pi win needs replication.

## Why fewer decodes did not settle the question

Pooled diagnostic events from two boots per cell. Stock counters come from the earlier compilation campaign, larger nursery counters from the second campaign. These were separate runs and timing comparisons above exclude them.

| Workload | Layout | Decodes | Same mapping, operations gone | Resets | Replaced countdowns | Lost ≥32,768 progress |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Chromium | Stock | 4,588,590 | 2,265,549 | 388 | 2,322,819 | 268 |
| Chromium | Larger nursery | 4,332,085 | 1,968,059 | 297 | 2,363,853 | 208 |
| Pi | Stock | 1,207,733 | 479,827 | 95 | 723,577 | 809 |
| Pi | Larger nursery | 1,128,965 | 413,487 | 74 | 710,499 | 618 |

Only 0.012% of stock Chromium countdown replacements and 0.112% of Pi replacements lost at least 32,768 units of estimated progress. Preserving every displaced countdown would mostly preserve very little progress per replacement.

Missing operations for an unchanged mapping accounted for 49% of stock Chromium decodes and 40% of Pi decodes. Those events fell by 13.1% and 13.8% with a larger nursery. Total decodes fell by only 5.6% and 6.5%. The counters cannot tell us how much of that work was on the critical path.

Next measure time spent decoding recurring blocks during individual slow interactions. Check the current upstream cache implementation before prototyping selective retention. Any reuse must still validate code, mappings and invalidations. Require repeatable gains across workloads before changing defaults. Neither experiment requires app routing or moving session state to the host.

## What the counters mean

The [lab patch](../tools/live-heat.mjs) verifies the original kernel hash and instruction bytes before editing an in-memory copy. Offsets and locals are specific to this build. Re-derive them from disassembly after any SDK change. Counter builds add one shared 64 KiB page per worker with a single writer. Worker snapshots are asynchronous, so the summary allows 1% skew in category totals.

- At 0x22001 before decode, classify the old slot by empty, different guest PC, remapped host address, missing operations for the same PC and address (`gone`), or other change. These are events, potentially many per block. They do not measure avoidable wall time. Arena reset and discarded-operation markers are counted separately.
- `replaced` counts positive countdowns with no carried progress and a remainder within the CPU's current threshold. Estimate lost progress from that threshold minus the remainder. Threshold changes can bias this estimate. Aging of surviving entries is counted separately.
- At 0x24f23, count outer ready checks, excluding internal compiled hops and self-loop repetitions. The CPU pointer here is local 3, while the decoder uses local 1. The progress buckets are cumulative. A frequently executed block can appear many times.
- `charge4` changes the two countdown operands at 0x250e8 and 0x250f2 to charge at least four instructions per visit. Retired instruction accounting stays intact. `ring64` changes the tenured ring mask and nursery size in kw_cpu_init at 0x70cd30 and 0x70cd3b. The ring shrinks from 131,072 to 65,536 slots and the nursery grows from 291,840 to 357,376. Both layouts hold 422,912 operations. Giving new blocks more room can evict long-lived blocks sooner.

## What ran

Apple M2, Node 24.24.0 arm64 with JSPI, pinned unkernel e33fa0c, four vCPUs with affinity set to all. Each campaign uses fresh disposable Linux guests in stock, candidate, candidate, stock order for each workload. Two additional boots per workload collect counters separately. The second half reverses the Chromium path order. The first charge4 diagnostic pair was repeated after extending the counters and occupies the first position in the files. A preliminary probe used the wrong CPU local in ready() and was discarded before timing. All four timing observations per workload per campaign are included.

- [Chromium](host-js-interaction.md) runs in 2 GiB with a headless Wayland compositor. Each boot measures 12 injected keys per path on a controlled 16K search fixture. Guest JS and the cached worker control alternate. The endpoint is a changed compositor pixel. Ranking and synthetic cookie, local storage and session storage checks run in the fixture. This does not measure internet page loads, physical display latency or real logins.
- [Pi](arm-cross-cpu.md) runs offline in 1 GiB with the pinned CLI. Each boot warms up once, then runs three passes. Sum Git search, edit, gzip verification and SQLite time within each pass, excluding the separate RPC identity check. No model request or real credentials are involved.
- Each reported time is the median of two boot medians. Compare within each campaign. Two boots per condition give directional evidence only. Instrumented rows are excluded even though they contain timings.

## How to reproduce

Install the repository dependencies and prepare the [agent pack](agent-performance.md). Run from the repository root with Node 24.24.0 and a fresh output directory.

```sh
lab=$(mktemp -d)
pack="$lab/pack"
bash tools/prepare-agents.sh "$pack"
bash tools/bench-live-heat.sh "$lab/charge4" "$pack" charge4
bash tools/bench-live-heat.sh "$lab/ring64" "$pack" ring64
node --test test/live-heat.test.mjs
node tools/live-heat-summary.mjs "$lab"
```

Omit the directory argument to validate and summarize the checked-in JSONL files instead.

Raw runs for charge4 ([Chromium](benchmarks/live-heat-charge4-keys.jsonl), [Pi](benchmarks/live-heat-charge4-pi.jsonl)) and ring64 ([Chromium](benchmarks/live-heat-ring64-keys.jsonl), [Pi](benchmarks/live-heat-ring64-pi.jsonl)).
