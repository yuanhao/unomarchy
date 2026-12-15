# Unomarchy performance roadmap

15 December 2026 · [Runtime dashboard](performance-dashboard.md) · [Typing under load](input-load.md) · [Decode costs](arm-decode-time.md) · [Earlier log](performance-tuning.md)

## Decision after the local trials

**Keep the stock execution engine and Linux Chromium.** Test the [curated desktop candidate](https://github.com/yuanhao/unomarchy/blob/e25355a/docs/performance-candidate.md) independently of the emulator experiments. Leave instant scrolling opt-in. The broadest near-term opportunity is reducing the time people wait for a visible response while their apps are busy. The strongest measured throughput gains so far apply to specific operations.

### Delivery priorities

1. **Validate the desktop candidate before merging.** Compare main with the curated branch using the same image, resolution, device scale and browser. Include input during builds, focus, tiling, fullscreen, workspace moves, clipboard, persistence, offline use and relay browsing. Check final size and focus after every drag. Run the two-hour mixed-use soak and collect peak memory. Turn off pacing with `resize=immediate`, omit `scroll=instant` to restore smooth scrolling, and revert the UI changes together if navigation or persistence regresses. Keep the research branch separate.
2. **Measure and improve visible response across apps.** Record host input, Wayland submission, surface commit, compositor upload and host frame presentation separately. Include the same Foot and Chromium probes used for the dashboard. Compare damaged area and bytes copied for active and hidden windows before changing drawing. Prioritize a reduction in p95 delay with sharp text, correct pointer coordinates and unchanged output. Preserve full resolution and automatic CPU selection.
3. **Prototype cooperative backoff for owned background work.** [Four paired boots](input-load.md) found 25% lower Chromium and 38% lower Foot p95 under contention, with 13% less background throughput. A fixed cap also slowed throughput in continuous typing tests. Test short-lived activity hints in one owned job queue, starting with background indexing or compression. Keep the mechanism opt-in. Avoid process-name rules, key content, shared activity logs and global priority changes. Compare a fixed amount of work with and without typing. A proposed next gate is a repeatable 15% p95 improvement, no worse first key and at most 10% longer task completion. This trial measured rate only and has not met that gate.
4. **Accelerate operations that already show a gain.** Begin with the [Pi archive workflow](hybrid-pi.md). Provide an explicit, bounded streaming WASI filter with cancellation, output validation and Linux fallback before any write. Preserve GNU grep. Measure the complete workflow including transfers. Compare each agent separately with local fixtures before exposing a shared command. SQLite is the next candidate only after profiling where it spends time. Avoid application-name routing and transparent substitution of system binaries.
5. **Gate further engine work on the next compatible SDK.** On this run upstream HEAD was still 294f213 and npm latest was 0.3.0-261211-8c60aa6. Repeat the [upstream review](upstream-performance.md) before upgrading. Require a matching SDK and kernel, floating-point and vector correctness, and live Chromium, terminal and Pi comparisons. Profile execution of already decoded operations, region exits and memory translation on that build. Reopen selective retention only if repeated decoding becomes a substantial part of slow interactions.

### What the latest experiments ruled out

- [Earlier ARM64 compilation and a larger nursery](arm-live-heat.md) failed to produce a repeatable application gain. [Direct timing](arm-decode-time.md) puts repeated decoding below 2.1% of estimated process CPU for the slowest guest search keys in both samples. No selective retention patch is warranted on this build. Earlier host Wasm optimization also failed screening.
- The [cached worker](host-js-interaction.md) cut median key-to-pixel time from 299.5 to 122.5 ms on one cooperating search page. It cannot safely infer which arbitrary guest functions are portable. Keep guest JavaScript, profiles, cookies, tokens, files and session ownership in Linux. Only explicit, trusted operations should receive the minimum input they need, with isolated state, expiry, revision checks and a local fallback.
- Direct mounts and snapshots remain tools for storage or startup. Neither addresses the measured interaction costs. No experimental browser replacement or new system-wide speed claim is justified by these samples.

### Verification status

The dashboard includes disposable guest input, offline CLI actions and instrumented execution. All 164 non-Playwright tests passed. The installed Chrome process exited at launch and the matching Playwright shell failed macOS Mach service registration. It does not certify a GPU-backed host desktop, real account sessions, the network relay or two hours of stability. Those checks remain release gates. The remaining items below describe the larger product program and its acceptance targets.

## Earlier evidence and decisions

| Finding | Decision |
| --- | --- |
| [Chromium resizing](interaction-performance.md) went from a median of zero to nine acknowledged updates during a drag. Foot already kept up. | Keep per-window pacing and immediate final delivery. Verify visible frames on the host. |
| [Wheel tests](interaction-performance.md) saved 27–30% CPU by skipping animation. | Keep instant scrolling optional. Retain normal scrolling for users who prefer it. |
| [Menu and grid tests](interaction-performance.md) removed repeated DOM work. The largest gain was in an isolated 400-item grid. | Keep element reuse. Measure actual host interaction separately. |
| [Pi archive workflow](hybrid-pi.md) took 34.2% less time with WASI compression and decompression. GNU grep remained preferable. | Keep the filters opt-in. Test other operations individually, including all data transfer costs. |
| [Direct mount](agent-performance.md) reduced initial guest reads by 77% across four version checks. Host verification still read every byte. | Use for guest storage and I/O. Track downloads and steady-state speed separately. |
| [Chromium script profiling](app-performance.md) found 59.9% of sampled guest user execution in the decoded interpreter. | Investigate why hot code stays there. This percentage applies to that workload and is not a prediction of achievable speedup. |
| [Three-engine comparison](engine-comparison.md) found mixed results. The tested published package predated the [upstream JIT changes](upstream-performance.md). | Keep the pin pending a repeatable improvement from a matching SDK and kernel. |

## Longer-term work and original estimates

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

**Next release milestone** — record a visible desktop session with a busy guest, repeat it against the previous build, and identify where the slowest interactions spend their time. Use that result to choose the next implementation.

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
