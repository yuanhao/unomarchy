# Typing under background CPU load

[Dashboard](performance-dashboard.md) · [Raw comparison](benchmarks/input-load.jsonl) · [Raw follow-up](benchmarks/input-sweep.jsonl) · [Earlier PTY tests](runtime-performance.md)

## Initial comparison

Four 4-vCPU guests each ran Foot and Chromium. At four hash jobs versus idle, pooled p95 key-to-pixel time rose from 14.49 to 22.47 ms in Foot and from 42.39 to 76.12 ms in Chromium. With three jobs those times were 16.80 and 68.48 ms, at a cost of 17.6% lower median background throughput. The reduction from four jobs to three improved each application's per-boot p95 in only two of four boots.

At four jobs, Chromium's p95 time to the last observed matching surface commit was 67.85 ms, versus 35.92 ms idle. Median screenshot work stayed close to 4.9 ms. The slowdown is already observable before the final screenshot. We cannot assign the extra time to any one component of the guest, relay, or scheduler. These measurements do not include an internet relay.

## Follow-up with lighter loads

The [reversed sweep](benchmarks/input-sweep.jsonl) tested idle, one, two and four jobs. Comparing two with four, Chromium p95 fell from 85.14 to 59.82 ms (30% lower), Foot from 22.37 to 11.25 ms (50% lower). Both improved in all four paired boots. Hash throughput fell from 446.15 to 303.21 MiB/s (32% lower). With one job Chromium reached 46.51 ms at 152.55 MiB/s. A permanent concurrency limit trades away substantial background progress.

Foot's idle p95 exceeded its light-load p95. The screenshot check also took longer at idle. This makes the case for checking the same workload on a visible desktop before changing scheduling. The experiment cannot tell whether host power state, cache warmth, timing of the guest or some other factor caused the difference.

## Yielding briefly during typing

**Advance the cooperative approach to a real job trial. Keep default scheduling unchanged.** The same input hint helped two unrelated foreground programs without identifying the app. It requires background jobs that agree to yield. It cannot accelerate an arbitrary foreground process when there is no competing work.

| Four jobs per VM | Steady | Yield during input | Change |
| --- | ---: | ---: | ---: |
| Chromium median | 57.40 ms | 45.09 ms | −21% |
| Chromium p95 | 74.52 ms | 55.90 ms | −25% |
| Foot median | 9.41 ms | 7.88 ms | −16% |
| Foot p95 | 21.05 ms | 13.09 ms | −38% |
| Background throughput | 541.51 MiB/s | 471.31 MiB/s | −13% |

Per-boot p95 improved in all four pairs for both apps. The matching commit p95 also fell from 70.14 to 50.99 ms for Chromium and 14.96 to 9.17 ms for Foot. Excluding the first key after each pause, screenshot p95 still fell from 72.77 to 53.28 ms and 19.96 to 11.63 ms respectively. There are only 12 first keys per condition per app, so the first-key p95 in the summary is the single worst observation.

The larger idle gaps in this trial give hash jobs extra time to catch up. Compare against the steady control in this table only. The earlier continuous typing trials have different duty cycles. The idle portion, hash workload and 160 ms deadline are experimental choices. Sustained typing would leave less time for recovery.

### How the input hint works

The [burst trial](benchmarks/input-burst.jsonl) runs four workers in each condition. Each app receives three groups of eight serial keys with a 1.2 second pause before each group. Every boot measures both conditions. Two start with steady throughput and two start with the adaptive policy. The guest helper is present in both conditions. Only the adaptive path pays the pulse and polling costs.

After delivering a key, the host may emit a fixed activity byte through a private guest PTY, at most once per 65 ms. The byte carries no key value, app name, clipboard or credentials. The timing does reveal activity. The helper sets a temporary flag inside this disposable guest and clears it after 160 ms of silence. Two of four cooperating hash workers check the flag between verified 256 KiB chunks and wait in 5 ms increments while it exists. No other process is suspended or reprioritized. The harness checks that the helper saw input and the flag cleared. This mechanism only controls the benchmark workers.

A product version should avoid a shared file flag. Keep the deadline in the owned job queue, let workers ignore expired hints if a controller disappears, cap consecutive deferrals to prevent starvation, and avoid storing activity history. A complete test would include a fixed-size build, large archive, and a coding agent, with task completion time, first key after idle and sustained key latency. The trial uses a fixed number of inputs and reports background rate over varying elapsed times. Rate alone cannot predict completion time for a real project.

## Method

The [harness](../tools/bench-input-load.mjs) starts a fresh offline Linux guest with 2 GiB and four vCPUs on an Apple M2, running Node 24.24.0 with JSPI, the pinned kernel and wland headless with a 1024 × 768 output. The host injects KeyA after a varying 25–43 ms delay following the previous result. It checks a unique RGB marker at (96, 96) in the target window. Foot runs a raw Python reader which verifies each byte and paints a terminal rectangle with ANSI escapes. Chromium checks the input text and changes a small DOM rectangle. Four warm-up keys precede every 24 measured keys. The two apps run in the same VM and take turns receiving focus.

- The first series always starts idle and reverses the order of three and four jobs. The follow-up reverses the whole sequence including idle. Each series uses four independent boots in forward, reverse, reverse, forward order. Reverse also switches which application goes first. Counterbalancing reduces order bias but ties application order to load order.
- Each background process repeatedly hashes 256 KiB and verifies the digest. Throughput sums per-process rates over the loaded phase including focus changes, warm-up, and polling. The dashboard uses the median of those four rates. The number of processes changes. VM CPU count, priorities, and ARM64 execution settings stay fixed.
- Each raw sample contains elapsed ms to the verified screenshot, ms to the latest target commit seen before that check, total screenshot check time in ms, and number of checks. Multiple commits can arrive between polls. Commit timing is a proxy. Reading the window adds overhead. Use nearest-rank percentiles across 96 keys per application and load. Inspect `byBoot` in the summary to see how variable the results were.
- Serial inputs cannot measure queued typing bursts, physical keyboard delay, GPU composition, screen scanout, or a full Hyprland session. The simple input fixture has much less work than the [16,000-row search](host-js-interaction.md). Neither represents every web page. The throughput tradeoff is specific to this workload.

## Reproduce

From the repository root with dependencies and arch-next.erofs available, run each series sequentially.

```sh
lab=$(mktemp -d)
for order in --forward --reverse --reverse --forward; do
  node --experimental-wasm-jspi tools/bench-input-load.mjs "$order" >> "$lab/load.jsonl"
done
for order in --forward --reverse --reverse --forward; do
  node --experimental-wasm-jspi tools/bench-input-load.mjs --sweep "$order" >> "$lab/sweep.jsonl"
done
for order in --forward --reverse --reverse --forward; do
  node --experimental-wasm-jspi tools/bench-input-load.mjs --burst "$order" >> "$lab/burst.jsonl"
done
node tools/input-load-summary.mjs --burst "$lab/burst.jsonl"
node tools/input-load-summary.mjs "$lab/load.jsonl"
node tools/input-load-summary.mjs --sweep "$lab/sweep.jsonl"
node --test test/input-load.test.mjs
```

Omit file paths to summarize checked-in observations. The dashboard test also verifies that `node tools/performance-dashboard.mjs` regenerates [the report](performance-dashboard.md) exactly.
