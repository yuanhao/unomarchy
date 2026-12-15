# Runtime measurements

[Optimization plan](performance-roadmap.md) · [Typing method](input-load.md) · [Engine method](arm-decode-time.md)

Generated from the checked-in JSONL files with `node tools/performance-dashboard.mjs`. Times in milliseconds on Apple M2. Each section uses a separate workload.

## Typing under load

Each row pools 96 keys per application over four boots. Lower latency is better. Higher background throughput is better. The idle run has no hashing jobs.

### First comparison

| Hash jobs | Foot p50 | Foot p95 | Chromium p50 | Chromium p95 | SHA-256 MiB/s |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | 9.48 | 14.49 | 34.37 | 42.39 | — |
| 3 | 7.92 | 16.8 | 52.31 | 68.48 | 423.07 |
| 4 | 8.86 | 22.47 | 56.84 | 76.12 | 513.68 |

### Follow-up with reversed load order

| Hash jobs | Foot p50 | Foot p95 | Chromium p50 | Chromium p95 | SHA-256 MiB/s |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | 9.91 | 17.63 | 32.85 | 36.27 | — |
| 1 | 6.43 | 8.03 | 35.58 | 46.51 | 152.55 |
| 2 | 7.16 | 11.25 | 41.7 | 59.82 | 303.21 |
| 4 | 10.16 | 22.37 | 66.05 | 85.14 | 446.15 |

### Four jobs with pauses between typing bursts

| Scheduling | Foot p50 | Foot p95 | Chromium p50 | Chromium p95 | SHA-256 MiB/s |
| --- | ---: | ---: | ---: | ---: | ---: |
| Steady | 9.41 | 21.05 | 57.4 | 74.52 | 541.51 |
| Yield during input | 7.88 | 13.09 | 45.09 | 55.9 | 471.31 |

## ARM64 decode cost

Estimated share of process CPU in two separate sampling campaigns. Repeated decoding is included in all decoding.

| Probe | Repeat 1/64 | Repeat 1/256 | All 1/64 | All 1/256 |
| --- | ---: | ---: | ---: | ---: |
| Chromium search | 2.42% | 2.11% | 4.96% | 4.22% |
| Slowest quarter | 1.99% | 1.63% | 4.32% | 3.86% |
| Pi tasks | 1.09% | 0.76% | 2.58% | 1.84% |

## Host Wasm optimization

Median of two boot medians for each Node setting. A positive change means more time.

| Probe | Default | Earlier | Time change |
| --- | ---: | ---: | ---: |
| Chromium search | 286.75 | 300.50 | +4.8% |
| Cached worker control | 119.25 | 120.50 | +1.05% |
| Pi task sequence | 933.58 | 929.32 | -0.46% |
