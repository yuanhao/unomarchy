# Runtime responsiveness after boot

[ARM64 translation reuse and generated code measurements](arm-stack.md)

14 December 2026 · feature/browser-performance-p0-p3 · baseline e3fa563

## Decision

Keep the desktop redraw optimization. Leave ARM64 scheduling, Chromium flags and application priorities at their shipping settings. No snapshots, relay, credentials or cloud inference were used. This experiment measures ongoing interactions after boot. See [the broader tuning log](performance-tuning.md) for prior startup, CPU and rendering work.

## Desktop shell

Each tiler layout or focus notification previously replaced both the workspace buttons and the entire dock. In fast.mjs and fast-extra.mjs the workspace bar now compares the active, occupied and prepared workspaces. The dock checks ordered keys, app IDs, titles, label, icon readiness and the identities of the icon map, app list and pins. The shell replaces these collections when loading new data. If a future caller mutates one in place it must explicitly call refresh(). A window move can reuse its button because focus resolves its current workspace by key. Visibility, standby visits, sizing, Wayland focus, geometry and explicit refreshes still run.

The [DOM test](runtime-shell.jsonl) runs the actual fast-extra.mjs helpers inside offline guest Chromium with 80 catalog entries, five pins and four windows. Each batch cycles focus 200 times. The control forces both rebuilds with fresh workspace state and dock.refresh(). This emulates the old policy using current helpers. The first pair warms the code.

| 200 notifications | Warm-up | Measured A | Measured B | Direct child list mutations per batch |
| --- | ---: | ---: | ---: | ---: |
| Forced rebuild | 2625.2 ms | 1551.9 ms | 1718.5 ms | 400 |
| Reuse unchanged controls | 29.9 ms | 19.7 ms | 39.6 ms | 0 |

All six batches produced identical final HTML. The ratio of the two measured means is 55.2× for this isolated work. The shell normally runs in the host browser. These absolute guest times cannot predict host savings. The harness excludes the rest of the tiler, compositor, styles, input delivery and paint. A real mount, rename or workspace switch can still require rebuilding. There is no measured desktop-wide speedup.

## ARM64 yield interval

The lab helper pins the SMP kernel SHA-256 via arm-threshold.mjs, preserves its default threshold and validates two signed LEB128 operands against the original comparisons in kw_cond_resched_poll and user_mode_loop. The 4 ms candidate changes those yield checks only. The timer tick and device waits stay unchanged. All trials use disposable arch-next.erofs VMs, 4 vCPUs, 1024 MiB, worker and shared memory on an Apple M2 Mac with Node 24.7.0. Host load varied substantially. Treat two VMs per setting as exploratory.

### Live Pi 1.8.0

A hash-checked binary is mounted read-only. Each VM starts one offline RPC session and keeps it alive. A fresh request ID identifies each response. The lab checks session identity and output for every command, including an 8,000-line Git fixture, a one-line edit, gzip round trip, checkout and SQLite sum of 32,004,000. Timings include Pi, shell launch and local tool work. The SQLite job starts Python on each request. No model latency is included. These results do not establish performance for Claude Code, Codex or OpenCode.

| Median ms across six measured passes per setting | 20 ms stock | 4 ms |
| --- | ---: | ---: |
| Session state | 6.09 | 7.93 |
| Git search | 138.36 | 169.07 |
| Edit and diff | 241.96 | 255.97 |
| Compress, compare, check and restore | 350.25 | 333.38 |
| Python and SQLite | 1274.51 | 1203.12 |

[Raw Pi results](runtime-pi.jsonl) in launch order 20, 4, 4, 20. Pass zero warms each VM. Subsequent passes in one VM are correlated.

### Live Chromium

[Raw browser results](runtime-chromium.jsonl) use the existing 2,000-row scroll fixture served over guest loopback. Synthetic key events start two passes of 120 animation intervals. Each run checks the initial computation and final scroll positions 2904 and 0, then checks three executions of the V8 workload against the host reference. Script totals sum the four pairs of timed sections in each invocation. The first invocation is warm-up.

| Yield in run order | Down / up p95 callback gap, ms | Warm-up script, ms | Subsequent scripts, ms |
| --- | ---: | ---: | ---: |
| 20 | 66.7 / 16.7 | 2853 | 1164, 1048 |
| 4 | 66.7 / 16.7 | 2525 | 1293, 1236 |
| 4 | 50.0 / 33.2 | 1845 | 966, 848 |
| 20 | 33.4 / 16.8 | 1769 | 1147, 1032 |

Headless callback gaps describe guest scheduling. Physical input, displayed frames, public sites and video playback remain unmeasured here. Neither scroll direction nor script timing supports a general 4 ms win.

## Terminal under contention

The [screening data](runtime-terminal.jsonl) contain 80 idle and 80 loaded requests per VM after five warm-ups. Missing policy means stock. A raw PTY disables echo. Python reads each lowercase byte and must return its uppercase counterpart. Timing starts at host write and ends at the checked reply. Requests are serial with varying delays. This excludes physical input, host timer delays before sending, terminal rendering and display. Four guest processes repeatedly hash and check 256 KiB blocks. Aggregate MiB/s sums rates over each worker's lifetime, including polling and slightly staggered starts. Host busy is machine-wide.

| Screen | Loaded p95 ms, two runs | Aggregate MiB/s |
| --- | ---: | ---: |
| Stock 20 ms | 12.40, 14.58 | 289, 280 |
| 4 ms | 11.16, 17.72 | 291, 188 |
| 20 ms, workers on CPUs 1–3 | 11.31, 3.34 | 207, 308 |
| 20 ms, workers at nice +10 | 8.48, 11.74 | 367, 315 |

The policy screen ran later than the initial stock trials. Changed host load confounds this comparison. CPU affinity restricts the workers without guaranteeing an exclusive CPU for interactive work.

### Alternating priority confirmation

The [confirmation series](runtime-priority.jsonl) used four adjacent pairs in AB, BA, BA, AB order, where A is stock and B runs only the four hashing jobs at nice +10. Across the screening and confirmation trials there were 2,560 checked terminal replies excluding warm-up. The table shows medians of four per-VM statistics under load.

| Background policy | Median round trip | p95 round trip | Hash throughput |
| --- | ---: | ---: | ---: |
| Stock | 1.97 ms | 15.15 ms | 339.3 MiB/s |
| nice +10 | 2.14 ms | 13.16 ms | 314.6 MiB/s |

All four pairs improved p95, by 2.90, 2.50, 0.72 and 1.07 ms respectively. The median of per-run p95 values fell 13%, while typical latency rose and throughput fell 7.3%. This is a candidate for deliberately low-priority batch jobs only. No global process policy was applied.

## Validation scope

114 Node tests across 18 suites and two Python renderer checks passed. The three host Playwright end-to-end scripts (desktop, fast and return) were excluded. The real DOM fixture runs inside guest Chromium and does not validate the full host session. This leaves visible end-to-end responsiveness and full desktop regression coverage open.

## Reproduction and follow-up

Use the repository dependencies, the matching arch-next.erofs and a Node build with JSPI. PACK points to the local directory containing the pinned Pi 1.8.0 binary. Run each group sequentially and retain stdout as JSON Lines. The kernel patch rejects unknown builds. Tests assert operand boundaries, PTY failure handling, button reuse, visibility and invalidation. The shell harness checks final HTML and replacement counts.

```sh
run_vm() { node --experimental-wasm-jspi "$@"; }
for i in 20 4 4 20; do run_vm tools/bench-runtime.mjs "$i"; done
for p in reserve nice nice reserve; do run_vm tools/bench-runtime.mjs 20 "$p"; done
for i in 20 4 4 20; do run_vm tools/bench-live-pi.mjs "$PACK" "$i"; done
for i in 20 4 4 20; do run_vm tools/bench-live-chromium.mjs "$i"; done
run_vm tools/bench-live-chromium.mjs 20 shell
for p in stock nice nice stock nice stock stock nice; do run_vm tools/bench-runtime.mjs 20 "$p"; done
node --test test/runtime.test.mjs
```

The next useful measurement is input-to-present latency in a visible host tab during real typing, switching, resizing and scrolling with background work. Pair runs on the same host and resolution, compare slow frames and throughput, and check workspace moves, fullscreen, standby and dock menus. The shell change is isolated to the page-drawn desktop. It cannot accelerate guest JavaScript, Linux processes or model responses. No production deployment is part of this test.
