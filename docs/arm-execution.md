# ARM64 execution experiments

[Process affinity and runtime compilation measurements](arm-affinity.md)

[Direct Zig emitter build and benchmarks](arm-emitter.md)

[ARM64 translation reuse and generated code measurements](arm-stack.md)

[ARM64 register addressing and agent profiles](arm-registers.md)

14 December 2026 · [Application baseline](app-performance.md) · [Coding agents](agent-performance.md)

Two separate experiments use the ARM64 emulator shipped in unkernel
e33fa0c. Both operate on a private copy of the SMP WebAssembly module.
No binary or package edits are saved. The public desktop retains stock
execution. A changed kernel digest fails closed. Rebuild and remeasure
from upstream source when upgrading, never carry offsets across builds.

## When to translate a block

The previous cost hint could double the compilation threshold. This
experiment changes the base itself. The emulator counts retired
instructions in a block, then compiles hot guest code into WebAssembly.
For short-lived code the compilation can cost more than it saves. For
long loops waiting too long leaves useful code in the interpreter.

[Threshold implementation](../tools/arm-threshold.mjs) follows
unkernel's build.zig option kwemu-jit-threshold. It changes three
i32 constants in kw_cpu_init and jitcore.install, including the overflow
check in costShift. The adaptive multiplier remains enabled. All settings
preserve instruction lengths. The 131,072 control must exactly match
the original SHA-256. A higher threshold leaves code uncompiled longer,
without changing CPU count or disabling compilation.

[First screen](arm-threshold-screen.jsonl) used one fresh VM per setting.
Changing the base from 131,072 to 32,768 increased Chromium script time
from 4,798 to 6,843 ms and compiles from 544 to 1,556. At 524,288 the
script took 4,810 ms with 218 compiles. Chromium startup fell from
4,935 to 3,892 ms. This motivated a separate comparison against 524,288.

## Application and agent comparison

[App timings](arm-threshold-apps.jsonl) · [Agent timings](arm-threshold-agents.jsonl) · [Excluded pair](arm-threshold-busy.jsonl)

The matched forward run used the stock VM followed by deferred compilation.
The reverse run flipped both the setting order and the workload order,
keeping Chromium last. Each VM used four vCPUs and 2 GiB on an M2 with
Node 24.7.0. Each agent ran a first version check from the same verified
read-only pack, except yoyo which was already in the image. No model calls.

**Use the forward pair as preliminary observations only.** During the
first reverse run a host sample reached 99.9% busy and stock OpenCode
took 50.46 s. We discarded that entire pair. On retry the host was below
45% before starting each agent VM but busier during the stock run
(75% vs 59% for OpenCode, 78% vs 47% for Pi). The final stock app VM
could not start under that target after ten samples, so we ran it as a
diagnostic. Do not treat the reverse pair or pooled averages as evidence
of speedup. Host busy counters were added to the agent harness for the
retry. The CLI summary checks row order and settings only.

Each time is in ms. The two right columns give the forward compilation
counts. Shorter time can come from fewer compiles, less host contention,
or both.

| Workload | Stock | Deferred | Reverse stock | Reverse deferred | Stock compiles | Deferred compiles |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| shell-sort | 784 | 806 | 856 | 825 | 98 | 67 |
| git-search | 88 | 102 | 98 | 86 | 0 | 0 |
| vim-edit | 714 | 802 | 804 | 824 | 96 | 65 |
| sqlite | 778 | 894 | 868 | 867 | 63 | 67 |
| python | 749 | 773 | 969 | 782 | 89 | 28 |
| gzip | 356 | 375 | 376 | 378 | 0 | 34 |
| image | 2210 | 2354 | 2610 | 2354 | 177 | 151 |
| chromium-start | 4538 | 4401 | 4805 | 4011 | 431 | 83 |
| chromium-script | 5088 | 5175 | 6104 | 5290 | 605 | 155 |
| yoyo | 77 | 70 | 82 | 32 | 0 | 0 |
| codex | 236 | 265 | 836 | 174 | 26 | 12 |
| pi | 11917 | 10252 | 15743 | 10835 | 1005 | 258 |
| claude | 571 | 594 | 595 | 587 | 7 | 9 |
| opencode | 16638 | 14746 | 21497 | 16680 | 1091 | 360 |

**Retain stock settings.** Deferred compilation reduced first version
times for Pi and OpenCode in the forward run by 14% and 11% respectively.
Vim and SQLite took 12% and 15% longer. The Chromium script took 87 ms
longer despite 450 fewer compiles. The experiment does not demonstrate
faster interactive coding, page loads or application startup in general.
Run `node tools/arm-comparison.mjs` to regenerate the table.

## Integer vector instructions

[SIMD implementation](../tools/arm-vector.mjs) inserts a guard before
the original A64 simd_arith.threeSame function. For full-width integer
ADD and SUB it directly loads both original Q registers, performs a
wrapping WebAssembly SIMD operation and writes the result. It covers
16 byte, 8 halfword, 4 word and 2 doubleword lanes. Both loads precede
the store even when the destination aliases a source. The branch returns
Exit.next and leaves NZCV and FPSR untouched. Scalar, saturating,
floating-point, narrow and other instructions retain the original code.
No guest memory translation, permission or fault checks are changed.

The [guest check](../tools/check-vector.py) assembles 56 functions.
Each runs on two boundary inputs and 32 deterministic random inputs.
Python verifies all lanes, upper-half clearing on narrow forms and NZCV.
The benchmark uses a separate process. Interpreter mode disables the
guest translator while the host still compiles WebAssembly.

For frequency measurements [the counter](../tools/dispatch-counters.mjs)
extracts the original ARM instruction from the upper half of a generic
decoded op. The mask 0xdf20fc00 must match 0x4e208400. Slot 256 counts
these matches. Counts exclude instructions that stay in compiled blocks.
Instrumenting the loop changes translation behavior, so the results are
a workload guide and cannot be converted directly into elapsed time.

## SIMD results

Both the original and modified interpreters passed 1,904 checks each.
All nine [application checks with SIMD enabled](arm-vector-apps.jsonl)
also passed, including Chromium's three checksum rounds. These are smoke
tests. More apps, hosts and browser engines would be needed for release.

In the [repeat measurement](arm-vector-family.jsonl), the median
16-lane byte ADD group took **55.31 ns stock and 21.97 ns with SIMD**
(2.52× observed). Each VM ran four trials of 8,000,096 groups. The VM
sequence was stock, SIMD, SIMD, stock. Per-VM medians in order were
49.81, 22.23, 21.97 and 61.51 ns. Guest JIT was off to isolate the
interpreter. Host load still varied across the run. The two stock medians
differed substantially and some unmodified operations varied too.
Discard the [initial busy run](arm-vector-busy.jsonl) for performance claims.

[Decoded dispatch counts](arm-vector-counts.jsonl) put the result in context.

| Task | Eligible vector ADD/SUB | All decoded dispatches | Share |
| --- | ---: | ---: | ---: |
| Git search | 102,701 | 7,190,956 | 1.428% |
| Chromium start | 346,593 | 536,292,675 | 0.065% |
| Chromium script | 473,972 | 761,719,787 | 0.062% |
| Python | 4,693 | 41,436,873 | 0.011% |
| ImageMagick | 130 | 29,696,487 | <0.001% |
| Vim | 129 | 23,529,120 | <0.001% |
| SQLite | 4 | 17,302,524 | <0.001% |
| Shell sort and gzip | 0 | 26,450,879 | 0% |

These are dispatch shares, not CPU time. The interpreter optimization
has little reach in these tasks. Before expanding it, profile individual
generic operations in Git, Pi and OpenCode and check CPU time in compiled
regions. No evidence here supports a general desktop speedup.

## Local variants

The local HTTP check verified the SIMD marker and kernel digest against
the tested binary. The modified kernels were executed in Node VMs. The
full browser boot with a modified kernel remains unverified.

Use an isolated development port and the arch-next image. Follow the
[agent lab instructions](agent-performance.md) for executable selection.
Open http://127.0.0.1:19171/agent-lab and check the variant in the banner.

```sh
AGENT_LAB=1 ARM_VARIANT=simd PORT=19171 IMAGE=arch-next.erofs node serve.mjs
```

Choose stock for the unmodified SMP control, defer for 524,288 or simd
for vector acceleration with the original threshold. Use the same hardware
and browser version for both sides. Each lab loads the extracted SMP kernel
through the same local route. Changing the environment requires restarting
the server. Omit both variables for the ordinary server. The route is
disabled by default, no user query selects a binary and the lab forces
keep=0 and net=0. No production rollout.

## Reproduction

Run in the feature checkout using Node 24, arch-next.erofs and the pinned
dependencies. The agents require the [prepared pack](agent-performance.md).
Run the jobs sequentially. Save stdout separately and keep the error
stream out of JSONL.

```bash
run() { node --experimental-wasm-jspi "$@"; }
for n in 131072 32768 524288 65536; do
  ARM_THRESHOLD=$n run tools/bench-apps.mjs time
done

for order in forward reverse; do
  if [[ $order == forward ]]; then
    args=()
    thresholds=(131072 524288)
  else
    args=(--reverse)
    thresholds=(524288 131072)
  fi
  for n in "${thresholds[@]}"; do
    ARM_THRESHOLD=$n run tools/bench-agents.mjs "$pack" --first "${args[@]}"
    ARM_THRESHOLD=$n run tools/bench-apps.mjs time "${args[@]}"
  done
done
run tools/check-vector.mjs
for variant in stock simd simd stock; do
  args=()
  if [[ $variant == simd ]]; then args=(--vector); fi
  run tools/bench-family.mjs --interpreter "${args[@]}"
done
run --import ./tools/pair-worker.mjs tools/bench-apps.mjs counts
run tools/bench-apps.mjs time --vector
```
