# ARM64 short-block promotion

[Follow-up in Chromium and Pi](arm-live-heat.md) · [Previous live profile](arm-cross-cpu.md) · [Counters](benchmarks/tier-counts.jsonl) · [Timing A](benchmarks/tier-pair-a.jsonl) · [Timing B](benchmarks/tier-pair-b.jsonl)

**Keep the stock promotion policy.** Earlier compilation helped one compact branch loop consistently. It did little for larger instruction footprints and cannot explain the decoded time in a running browser by itself.

## Is progress being lost?

The previous desktop samples showed a large decoded share. They did not expose per-block countdown history. For a controlled test, use the standalone Wasm64 ARM64 harness at [upstream 294f213](https://github.com/pithings/unkernel/commit/294f21348e98458a950cb2638f836e27114c7e22), the latest main revision at this check. This has the newer block table and region handling. It runs one CPU, without Linux or a browser. The shipping Unomarchy dependency remains e33fa0c.

A separate statistics build exposes the existing Ax and Gx counters. Four assembly programs each increment a register 16,777,216 times and check the final value through their exit status. Each site adds one and takes a branch over a trap. The loop trip count decreases as the number of sites grows. Loop-control instructions therefore differ across sizes. Compare policies within each row only.

| Sites | Trips | Stock compiles | Countdown work | Replaced counting blocks | Lost countdown progress |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 64 | 262,144 | 8 | 4,880,818 | 0 | 0 |
| 256 | 65,536 | 17 | 21,657,760 | 0 | 0 |
| 2,048 | 8,192 | 0 | 33,570,807 | 0 | 0 |
| 16,384 | 1,024 | 0 | 33,556,471 | 2,090,422 | 4,180,409 |

The 2,048-site case spreads work over too many low-frequency blocks to trigger compilation. The largest case also loses progress on replacement, but even a perfectly retained two-instruction site only runs 1,024 times. The stock base threshold is 131,072 instructions per block. A larger table alone would not promote those sites. Neither arena reset losses nor compiled-slot evictions occurred in these ten fixtures. The six ordinary benchmark cases also recorded no countdown loss from replacement. The diagnostic histogram records progress buckets, not an independent retired instruction total.

## Candidate

In a disposable copy of jitcore.ready, decrement the promotion countdown by at least four on block entry. The normal instruction budget, interrupt handling, self-loop accounting and code invalidation remain unchanged. No guest program names enter this decision. The script restores the temporary source after building and leaves the repository and installed engine untouched.

Apple M2, Zig 0.16.0, Node 24.24.0, chaining enabled. Both timed harnesses have statistics disabled. Two independent Node runs of the same builds each discard a warm-up pair and alternate six measured pairs per case. Percentage change compares medians. Negative means faster. All 280 timed and warm-up executions matched the separate counter build in instruction count and stdout. The assembly checks also require zero exit status.

| Case | Change A | Change B | Candidate wins / 12 |
| --- | ---: | ---: | ---: |
| Sieve | −1.0% | +0.1% | 4 |
| Memory | −0.4% | −0.3% | 9 |
| Fibonacci | −5.5% | −8.8% | 7 |
| Floating point | −1.4% | −0.7% | 10 |
| SHA | −1.6% | +0.3% | 8 |
| Interpreter | +0.1% | +1.2% | 8 |
| 64 sites | −6.7% | −5.5% | 12 |
| 256 sites | −0.1% | +1.0% | 8 |
| 2,048 sites | +0.8% | +0.4% | 3 |
| 16,384 sites | +0.9% | +1.7% | 6 |

The compact case benefits without increasing the number of compilations. The large cases still compile nothing. Noise, altered code layout and extra countdown work can influence small differences. The next useful evidence would be the same loss counters in a matched full Linux SDK/kernel build during Chromium input and Pi shell tasks. The standalone counters cannot establish those applications' eviction rates. Do not mix the newer CPU object with the older kernel ABI.

## Reproduce

From the repository root, with Zig 0.16.0, Python 3, Node 24 and a trusted local unkernel mirror containing the pinned revision, run the following. Build into a fresh temporary directory. The summary and tests read the checked-in JSONL files.

```sh
lab=$(mktemp -d)
export KWEMU_JIT_CHAIN=1
bash tools/build-tier-probe.sh "$lab/src" "$UNKERNEL"
node tools/bench-tier-probe.mjs "$lab/src" > "$lab/tier-counts.jsonl"
bash tools/build-tier-pair.sh "$lab/src"
for series in a b; do
  node tools/bench-tier-probe.mjs "$lab/src" --pair > "$lab/tier-pair-$series.jsonl"
done
node tools/tier-summary.mjs
node --test test/tier-summary.test.mjs
```
