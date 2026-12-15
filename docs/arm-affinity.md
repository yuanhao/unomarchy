# Does limiting CPU migration help ARM64 apps?

[Follow-up measurements of cross-CPU recompilation](arm-cross-cpu.md)

15 December 2026 · [Archived baseline](https://github.com/yuanhao/unomarchy/tree/archive/local-performance-bfb58da) · [Key trials](benchmarks/affinity-keys.jsonl) · [Pi trials](benchmarks/affinity-pi.jsonl)

**Keep normal Linux scheduling.** Restricting the process tree to CPUs 0 and 1 reduced the observed compilation count. It produced no consistent latency win. Keep this as a research tool only. No application routing rules, per-app profiles or production settings changed.

## Hypothesis

A process moving across virtual CPUs may cause repeated translation of its hot blocks. A smaller CPU set might reuse more generated code at the cost of parallelism. We tested Linux taskset on the foreground process tree, with four virtual CPUs available to the VM throughout. The host worker and VM configuration were unchanged. This tests scheduling on the pinned engine, without modifying its translator. JIT counters count all VM compilations. They do not identify duplicate code or measure migrations.

The upstream main revision was still 294f213 and npm latest was 0.3.0-261211-8c60aa6. See the [previous investigation](upstream-performance.md) for the ABI change and existing upstream optimizations. This test used the matched e33fa0c SDK and kernel.

## Observations

Apple M2, Node 24.24.0 with JSPI, arch-next.erofs. Four disposable VMs for each workload. Order was unrestricted, restricted, restricted, unrestricted. Each condition had only two independent boots. These are exploratory measurements.

| Chromium metric | Unrestricted | CPUs 0–1 |
| --- | ---: | ---: |
| Guest search key to compositor pixel, ms | 307.50 | 312.25 |
| Cached worker search key to compositor pixel, ms | 130.75 | 142.25 |
| VM compilations per trace | 240.5 | 200 |
| Compilation time per trace, ms | 69 | 63.5 |

The Chromium values are medians of two per-boot medians for each path. Each boot had 12 keys per path. The local path exercises the unchanged ARM64 guest. The worker path is a control for shorter compute time. The same 40 results and synthetic storage checks passed for all 96 keys. See [the fixture](host-js-interaction.md) for warm-up and pixel sampling. The launch mask is inherited. Chromium threads were not independently traced.

| Pi per-pass median | Unrestricted | CPUs 0–1 |
| --- | ---: | ---: |
| Four shell tasks, ms | 933.31 | 869.14 |
| VM compilations | 203 | 172 |
| Compilation time, ms | 55.5 | 40.5 |
| Host process CPU time, ms | 1817.5 | 1330.5 |

The Pi trial verifies the inherited mask inside a child shell, session identity, Git search, edit, compression round trip and SQLite sum. The table pools three measured passes per boot after one warm-up. CPU time includes the state check. Wall time sums the four tasks only. Per-boot median totals were approximately 1147, 864, 874 and 811 ms in execution order. The restricted case won the first pair and lost the second. Host contention and warm-up could explain the pooled difference. Do not infer a 7% general speedup.

The next useful engine experiment is to count identical compiled regions by virtual CPU on the same live workloads. Separate first translations from invalidations and retranslation before considering any shared cache. Preserve per-VM isolation and executable-page invalidation.

## Reproduction

Use the [pinned agent preparation](agent-performance.md) for the pack directory. Only the two benchmark runners read UNO_LAB_AFFINITY. Without it their original output format is preserved. No production service or relay is needed. The summary reads the checked-in JSONL files.

```sh
for mask in all 0-1; do
  UNO_LAB_AFFINITY=$mask node --experimental-wasm-jspi tools/host-js/keys.mjs
done
for mask in 0-1 all; do
  UNO_LAB_AFFINITY=$mask node --experimental-wasm-jspi tools/host-js/keys.mjs --reverse
done
for mask in all 0-1 0-1 all; do
  UNO_LAB_AFFINITY=$mask node --experimental-wasm-jspi tools/bench-live-pi.mjs "$pack"
done
node tools/affinity-summary.mjs
node --test test/affinity.test.mjs
```
