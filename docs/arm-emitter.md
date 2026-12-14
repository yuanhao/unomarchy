# Direct ARM64 JIT emitter experiment

[Running selected Linux jobs as WebAssembly](bulk-performance.md)

14 December 2026 · [Earlier translation prototype](arm-stack.md) · [Tuning log](performance-tuning.md)

## Implementation

Built the [Zig patch](../tools/arm-stack-emitter.patch) against unkernel e33fa0cd7c874eda0f3d586eb58832b14ccea7b1. Both the original and modified builds completed 50/50 installation steps with Zig 0.16.0 on Apple Silicon. The patched engine folds consecutive writes and reads of the same short local into a tee and reorders the two inputs to the wrapping address addition to expose another fold. There is no JavaScript bytecode transformation in these timings.

The measured artifact is the standalone wasm64 kwemu JIT harness. The Unomarchy desktop still uses the original Linux kernel. Rebuilding the whole kernel requires a separate Linux tree and a patched LLVM toolchain. This experiment provides no new browser frame, agent, or desktop latency measurements.

## Method

The [runner](../tools/bench-emitter.mjs) uses the upstream JIT host and the exact same ARM64 Linux ELF files from the stock build for both sides. One Node 24.7.0 process per series loads both harnesses. Every invocation uses a fresh instance, memory and JIT host. Elapsed time covers kwh_run, including guest execution and translation. Host module loading, instance construction and ELF copying are excluded. The initial paired round warms the host and is discarded. Six further rounds alternate both variant order and workload order. Suite time is the median of the six per-round sums. A negative change means faster.

The runner requires successful exits, active translation, matching guest instruction counts, identical checksums and zero JIT host errors. Tests compare all three series across processes. The control points both paths to the same stock build. It estimates noise on this machine and cannot establish statistical significance. The two measured comparisons use the [first run](arm-emitter-first.jsonl) and [repeat](arm-emitter-repeat.jsonl). The [control](arm-emitter-control.jsonl) uses the same candidate label for the second stock copy.

| Workload | Stock emitted bytes | Patched emitted bytes |
| --- | ---: | ---: |
| Prime sieve and Fibonacci | 32,720 | 32,260 |
| Memory copy and updates | 2,197 | 2,175 |
| Recursive Fibonacci | 6,760 | 6,674 |
| Matrix and floating point | 213,682 | 210,634 |
| SHA-256 | 19,201 | 18,945 |
| Bytecode interpreter | 7,776 | 7,646 |

## Timing results

| Comparison | Stock suite ms | Second suite ms | Change | Second faster |
| --- | ---: | ---: | ---: | ---: |
| Emitter first | 1009.74 | 987.04 | −2.25% | 4/6 |
| Identical stock control | 995.61 | 990.32 | −0.53% | 2/6 |
| Emitter repeat | 962.23 | 962.87 | +0.07% | 3/6 |

| Elapsed time change | First | Repeat |
| --- | ---: | ---: |
| Sieve | +2.73% | +3.00% |
| Memory | −1.95% | +5.95% |
| Recursive Fibonacci | +4.94% | +9.41% |
| Floating point | −6.64% | −1.95% |
| SHA-256 | −0.41% | −1.40% |
| Interpreter | +0.20% | +2.53% |

The initial aggregate improvement vanished on repeat. All six programs emitted fewer bytes but recursive Fibonacci slowed twice. Keep the emitter optimization disabled. All 252 invocations, including warm-ups and controls, agreed on guest output and instruction counts per workload. The timing runs used only the emitter patch. They exclude the separate correctness workaround described below.
## Correctness finding independent of the timing experiment

The emitter-only standard suite completed 55/61 build steps with five failed steps. Each SIMD-enabled Wasm mode failed the same saturation and SHA-3 vector test. The mode without SIMD passed. In a separate focused run, the **unmodified** pinned engine reproduced all five failures. The same seed reached the same program counter after 37 instructions, but the generated code reported x27 as zero while the reference had 0x08000000, the cumulative saturation bit. The focused case passed with Node's --no-liftoff option. This narrows the issue to an execution path on this host. It does not prove a specific V8 defect.

Two attempts were discarded. Recording saturation before adding the accumulator still failed at round 21. Falling back for the single multiply-accumulate form moved the failure to round 172 and a different vector result. The [separate SIMD workaround](../tools/arm-simd-widen.patch) instead widens both signed 16-bit operands independently, then multiplies the 32-bit lanes. It retains signed low/high selection, the full product width, saturation checks and accumulator handling. This is limited to the halfword case in emitQdmull. The six-mode focused test passed with that sequence.

The standard suite uses the same 300 random programs per mode. The exploratory 20,000-program run was stopped after reporting seed 193. No extended-suite pass is claimed. QEMU comparison and the optional lowered wasm32 JIT check were skipped because qemu-aarch64 and wasm-opt were unavailable. The upstream harness still runs native reference comparisons, lockstep checks and wasm64 workloads.

**Combined result.** With both patches the full standard upstream run completed 61/61 steps. Zig reported 241 passed and 10 skipped. Each of the six wasm64 JIT configurations separately reported 183 passed, one skipped, zero failures and zero compile failures. See the [selected upstream logs](arm-emitter-checks.txt). These runs establish a candidate correctness fix on this host. Test it independently on other engines before proposing it upstream. Neither patch is installed in the shipping runtime.
## Reproduction

Start in the Unomarchy checkout. Set UNKERNEL to a trusted local clone with the pinned commit, use Zig 0.16.0 and Node 24.7.0, and run sequentially on an idle host. A temporary archive keeps both builds separate from the source checkout. The benchmark builds used the same fuzz option to equalize build settings. That flag configures tests only. The standard test command below runs the default suite.

```sh
set -eu
d=$(mktemp -d)
export ZIG_GLOBAL_CACHE_DIR="$d/cache"
for kind in stock engine; do
  mkdir "$d/$kind"
  git -C "$UNKERNEL" archive e33fa0cd7c874eda0f3d586eb58832b14ccea7b1 build.zig build.zig.zon src include test | tar -x -C "$d/$kind"
done
git -C "$d/engine" apply "$PWD/tools/arm-stack-emitter.patch"
for kind in stock engine; do
  (cd "$d/$kind" && zig build -j2 -Dkwemu-a64-fuzz=20000 --summary all)
done
node tools/bench-emitter.mjs "$d/stock" "$d/engine" > "$d/first.jsonl"
# On this host the emitter alone reproduced a stock vector failure.
(cd "$d/engine" && zig build test -j3 --summary all) || echo "Inspect emitter-only failures"
mkdir "$d/control"
ln -s "$d/stock/zig-out" "$d/control/zig-out"
node tools/bench-emitter.mjs "$d/stock" "$d/control" > "$d/control.jsonl"
node tools/bench-emitter.mjs "$d/stock" "$d/engine" > "$d/repeat.jsonl"
node tools/emitter-summary.mjs "$d/first.jsonl" "$d/control.jsonl" "$d/repeat.jsonl"
git -C "$d/engine" apply "$PWD/tools/arm-simd-widen.patch"
(cd "$d/engine" && zig build test -j5 --summary all)
node --test test/emitter.test.mjs
```

The last test checks the committed evidence. If repeating the experiment, compare fresh summaries independently.
