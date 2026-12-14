# Unomarchy performance roadmap

[Key-to-pixel measurements, Pi integration and limits for self-installed apps](host-js-interaction.md)

[Experiment log](performance-tuning.md) · [Interaction results](interaction-performance.md) · [Engine comparison](engine-comparison.md)

**Proposed plan based on feature branch revision 6da2f45.** Prioritize how quickly a running app responds to input and finishes useful work. Keep ordinary ARM64 Linux applications working in the same desktop, with the same files, terminal and permissions. Accelerate selected work directly through WebAssembly or browser rendering APIs where measurements justify it.

## What the evidence supports

| Finding | Decision |
| --- | --- |
| [Chromium resizing](interaction-performance.md) went from a median of zero to nine acknowledged updates during a drag. Foot already kept up. | Keep per-window pacing and immediate final delivery. Verify visible frames on the host. |
| [Wheel tests](interaction-performance.md) saved 27–30% CPU by skipping animation. | Keep instant scrolling optional. Retain normal scrolling for users who prefer it. |
| [Menu and grid tests](interaction-performance.md) removed repeated DOM work. The largest gain was in an isolated 400-item grid. | Keep element reuse. Measure actual host interaction separately. |
| [Pi archive workflow](hybrid-pi.md) took 34.2% less time with WASI compression and decompression. GNU grep remained preferable. | Keep the filters opt-in. Test other operations individually, including all data transfer costs. |
| [Direct mount](agent-performance.md) reduced initial guest reads by 77% across four version checks. Host verification still read every byte. | Use for guest storage and I/O. Track downloads and steady-state speed separately. |
| [Chromium script profiling](app-performance.md) found 59.9% of sampled guest user execution in the decoded interpreter. | Investigate why hot code stays there. This percentage applies to that workload and is not a prediction of achievable speedup. |
| [Three-engine comparison](engine-comparison.md) found mixed results. The tested published package predated the [upstream JIT changes](upstream-performance.md). | Keep the pin pending a repeatable improvement from a matching SDK and kernel. |

## Delivery order

Estimates are engineering effort, subject to profiling and upstream availability. Phases 4 and 6 can proceed while waiting for phase 3.

| Phase | Deliverable and completion check | Estimate |
| --- | --- | --- |
| 1. Consolidate | Recheck the existing branch on a visible GPU-backed desktop. Verify focus, resizing, fullscreen, workspace moves, typing, clipboard, persistence and relay browsing. Document rollback for each default. | 1–2 days |
| 2. Measure interaction | Build a repository dashboard from versioned raw results. Connect input timestamps to guest commits and host presentation. Establish idle and busy baselines and run a two-hour stress test. | 2–4 days |
| 3. Compare upstream | Review [unkernel main](https://github.com/pithings/unkernel/commits/main) and run the [upstream review procedure](upstream-performance.md) before emulator work. Benchmark a compatible full release containing the translator and disk changes. Include floating point, terminal tail latency, Chromium, Pi and Linux applications. | 3–7 days once available |
| 4. Generalize WASI | Extract a reusable runner from the [bulk lab](bulk-performance.md). Define supported commands, input size thresholds, streaming, cancellation, limits, failure handling and fallback. Prove parity against Linux tools. | 1–2 weeks |
| 5. Accelerate measured hotspots | Start with SQLite and compression, then test JSON, hashing and image processing. Keep GNU tools wherever they win. Compare end-to-end workflows in Pi, Claude Code, Codex and OpenCode separately. | 1–3 weeks |
| 6. Improve presentation | Profile input queues, damaged regions, buffer copies, hidden windows and GPU composition. Inspect existing wland support first. Test under load with sharp text, correct pointer coordinates and immediate final geometry. | 1–3 weeks |
| 7. Research execution | Profile decoded hot blocks, translation costs, region exits, memory translation and invalidation on the new baseline. Compare larger regions, chaining and adaptive compilation. Revisit persistent caching only if reuse warrants it. Share generally useful changes upstream. | Ongoing |

**First milestone** — record a visible desktop session with a busy guest, repeat it against the previous build, and identify where the slowest interactions spend their time. Use that result to choose the next implementation.

## Compatibility and scope

- Keep Linux Chromium as the compatibility path. Investigate individual expensive subsystems before considering a browser fork or a WASM-native browser. Keep guest website code isolated from the host page. Opening another host tab does not count as a guest performance improvement.
- For coding agents, separate installation, startup, local tool execution, network waits and model response time. Use direct mounts for packaging and [snapshots](app-snapshots.md) selectively for startup. Measure search, edit, diff, test, database and archive operations in running sessions.
- Give accelerated tools only the required guest data and permissions. Preserve output, exit status, errors, signals and file effects. Fall back before side effects. Never retry a partially completed write blindly. Test malformed data, cancellation, large inputs and low memory.
- Keep automatic CPU selection and full resolution by default. Avoid wider flag sweeps, per-app snapshots and duplicate upstream work unless a fresh profile changes the decision.

## Proposed acceptance criteria

These are targets for the dashboard. The existing headless tests do not establish that the visible desktop meets them.

| Metric | Proposed target |
| --- | ---: |
| Terminal keystroke to visible update, p95 | <50 ms |
| Desktop input to visible response, p95 | <100 ms |
| Workspace switch to visible content, p95 | <100 ms |
| Ordinary application interaction and Chromium scrolling, measured separately during motion | ≥30 presented frames/s |
| Sustained Linux application throughput | 2× baseline |
| Selected accelerated development task throughput | 5× baseline |
| Two-hour mixed-use stress run | Zero crashes |

Use 6da2f45 as the initial baseline for future gains. Record host, browser, GPU, resolution, device scale, guest image, kernel, memory, CPU count and workload. Alternate paired runs, exclude documented warm-ups, report medians, p95, slow frames, CPU, peak memory and individual regressions. Keep offline and relay-backed tests separate. Verify output and final state before comparing times. Promote a change only when it wins repeatedly beyond run-to-run variation without losing functionality or materially regressing other workloads. Published results must distinguish application acknowledgement, host presentation and synthetic batch timing.

## Proposed effort allocation

| Work | Share |
| --- | ---: |
| Direct WebAssembly execution | 35% |
| ARM64 engine | 30% |
| Graphics and interaction | 20% |
| Chromium-specific research | 10% |
| Startup and storage | 5% |

Revisit the allocation after the visible desktop baseline. A 2–5× workflow improvement is an aspiration. Large isolated speedups do not establish a system-wide multiplier.
