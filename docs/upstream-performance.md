# Upstream performance review

14 December 2026 · [Hybrid Pi results](hybrid-pi.md) · [Earlier JIT experiment](arm-emitter.md)

## Check the upstream delta first

Before editing the emulator, fetch [unkernel main](https://github.com/pithings/unkernel/commits/main) and compare it with the dependency in package.json. Run the following in the Unomarchy checkout. A local clone argument is optional and saves network traffic. The script uses a temporary bare repository, prints the complete commit list and relevant diff statistics, then removes the temporary checkout.

```sh
bash tools/review-upstream.sh "$UNKERNEL"
```

The [reviewed range](https://github.com/pithings/unkernel/compare/e33fa0cd7c874eda0f3d586eb58832b14ccea7b1...294f21348e98458a950cb2638f836e27114c7e22) contains 26 commits. The installed version was 0.3.0-261208-e33fa0c. At review time the npm latest tag was 0.3.0-261211-8c60aa6, which lacks the December 14 JIT work. Check again before an upgrade.

| Upstream work | Decision for Unomarchy |
| --- | --- |
| [#323](https://github.com/pithings/unkernel/pull/323) coalesces and hoists address translation checks, restructures regions, trims register setup, batches growth and adds a four-way block table and chained transfer cache | Use upstream as the next JIT baseline. Retire our old emitter patch from active consideration. Do not copy offsets from earlier kernels. |
| [#319](https://github.com/pithings/unkernel/pull/319) handles page-crossing vector reads in compiled code and [#318](https://github.com/pithings/unkernel/pull/318) translates half-precision conversion | Measure vector workloads after upgrade. The earlier saturation failure concerns another operation. Recheck it before carrying the local workaround forward. |
| [#281](https://github.com/pithings/unkernel/pull/281) keeps eligible children on the parent's CPU, [#346](https://github.com/pithings/unkernel/pull/346) changes vfork parking, [#277](https://github.com/pithings/unkernel/pull/277) speeds kernel CRC | Repeat shell and archive benchmarks with the complete kernel. The stand-alone harness cannot measure scheduler or kernel CRC effects. |
| [#271](https://github.com/pithings/unkernel/pull/271) changes HTTP cache access, [#339](https://github.com/pithings/unkernel/pull/339) batches fragmented disk requests | Reprofile browser disk behavior before changing range batching. |
| [#128](https://github.com/pithings/unkernel/pull/128) supports repeated snapshot restores over in-memory copy-on-write disks | Use upstream support for future snapshot experiments. Runtime interaction stays the priority. |
| [#326](https://github.com/pithings/unkernel/pull/326) adds WebGL in upstream's web terminal | Evaluate applicability separately. Our desktop has its own display path. |

The pinned and fetched revisions have identical guest/src/kwwasi.c, js/core/wasi* files and test/kwemu-jit-host.mjs. The Pi integration tests use existing WASI support and do not implement a competing JIT. The upstream transfer cache accelerates jumps between compiled regions. The low reuse found in our earlier byte-identical module analysis is a different metric.

## Compatibility

The CPU/kernel ABI changed from 6 to 7, and [#324](https://github.com/pithings/unkernel/pull/324) raised the SDK's Node minimum to 24.20. Upgrade the full SDK/kernel pair in a separate trial. Do not replace only the embedded emulator object, reuse a saved VM across versions, or disable kernel digest checks. No dependency, snapshot or production runtime was updated.

## Local comparison

Both revisions built successfully with Zig 0.16.0 (50/50 steps each). The existing [stand-alone harness runner](../tools/bench-emitter.mjs) compares the same ARM64 binaries, on Node 24.7.0 on Apple Silicon. It directly instantiates wasm64 and uses the unchanged upstream test host, so the SDK's new Node minimum does not enter this test. Raw data use stock for e33fa0c and patched for upstream 294f213 without local patches. There were 336 invocations across four series, with matching checksums and instruction counts. Each series discards one warm-up pair and alternates six measured pairs per workload. The table shows percent change in median elapsed time. Negative is faster.

| Workload | [Unchained A](upstream-main1.jsonl) | [Unchained B](upstream-main2.jsonl) | [Chained A](upstream-chain1.jsonl) | [Chained B](upstream-chain2.jsonl) |
| --- | ---: | ---: | ---: | ---: |
| Sieve | −1.27 | −0.13 | −3.44 | −3.28 |
| Memory | +0.44 | +0.46 | +1.15 | −0.45 |
| Fibonacci | −15.35 | −15.97 | −30.86 | −28.98 |
| Floating point | +13.55 | +10.44 | +9.12 | +9.84 |
| SHA | −4.35 | −7.31 | −5.18 | −10.56 |
| Interpreter | −0.89 | −4.74 | −0.02 | +2.31 |
| Median of summed times | +5.44 | +3.51 | +1.42 | +3.04 |

The SDK enables chaining when tail calls are cheap. The standalone host defaults to off. Floating point takes roughly half this suite's time, so it dominates the aggregate. [Upstream's commit](https://github.com/pithings/unkernel/commit/b6e533c1d4991af539b5d078e3666c627ac8a304) reports 17.8% fewer main-thread cycles across 20 Debian workloads on one CPU. Our standalone programs, wall clock metric and workload mix differ. This is a comparison of revisions, not a causal attribution to a single pull request.

Keep the pin for now. When a matching distribution is available, compare complete kernels with the Pi workflow, interactive terminal under load, browser script and visible scrolling. Retain the floating-point case as a regression check. The local comparison excludes the Linux kernel, disk, host UI and browser.

## Reproduce

Use the repository's Node and Zig environment. UNKERNEL must point to a trusted clone containing both revisions. The script below creates two disposable source trees. No private working tree changes are included.

```sh
set -eu
d=$(mktemp -d)
for rev in e33fa0c 294f213; do
  mkdir "$d/$rev"
  git -C "$UNKERNEL" archive "$rev" build.zig build.zig.zon src include test | tar -x -C "$d/$rev"
  (cd "$d/$rev" && zig build -j3 --summary all)
done
for chain in 0 1; do
  for run in 1 2; do
    KWEMU_JIT_CHAIN=$chain node tools/bench-emitter.mjs "$d/e33fa0c" "$d/294f213" > "$d/run-$chain-$run.jsonl"
  done
done
node tools/emitter-summary.mjs "$d"/run-*.jsonl
```
