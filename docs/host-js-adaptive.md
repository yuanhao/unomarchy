# When to run guest JavaScript on the host

[Key-to-pixel measurements, Pi integration and limits for self-installed apps](host-js-interaction.md)

15 December 2026 · [Original fixed paths](host-javascript.md) · [Lab](../tools/host-js) · [Node measurements](benchmarks/host-js-adaptive.jsonl) · [Isolation measurements](benchmarks/host-js-isolation.jsonl)

**Keep this experiment opt-in.** Repeated CPU-heavy searches benefit when the guest can send an immutable dataset once and receive 40 results per request. Cheap queries can spend more time on the bridge than doing the work locally. Only two predefined operations participate. This does not accelerate arbitrary sites, Chromium generally, or other Linux applications.

## Live browser result

One in-app browser run on Apple M2, with Chromium in an ARM64 Linux guest and a Web Worker in the outer tab. Times in ms are totals for nine typo-tolerant searches, including calculation, communication, DOM changes and a synchronous layout read. The first connection check cost 176 ms and is included. No relay is required.

| Rows | Local rebuild | Local reuse | Adaptive reuse | Host queries | Local reuse / adaptive |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 80 | 583 | 219 | 239 | 0 | 0.92× |
| 4,000 | 786 | 580 | 544 | 0 | 1.07× |
| 16,000 | 2,048 | 1,824 | 1,180 | 7 | 1.55× |

The largest set saved 644 ms over the same DOM strategy. Reusing the 40 existing list entries already saved 224 ms over replacing them. Both smaller cases stayed local. Their differences show timing variability and routing overhead. All 27 queries produced matching lists across all three paths. The disconnected socket check passed.

## Two runs per guest and workload

Node 24.24.0 hosted the worker and emulator for these runs. Each cell gives the first and second nine-query totals in ms at 16,000 rows. Ratios use unrounded totals. The second Ladybird search trial overlapped the live browser experiment and had a 2,002 ms local query. Treat these small samples as exploratory.

| Guest and task | Rebuild | Reuse | Adaptive | Host queries per run | Reuse / adaptive |
| --- | ---: | ---: | ---: | ---: | ---: |
| Chromium fuzzy search | 2304 / 2636 | 2064 / 2321 | 1321 / 1412 | 7 | 1.56× / 1.64× |
| Chromium numeric sort | 581 / 671 | 434 / 419 | 373 / 408 | 0 | 1.16× / 1.03× |
| Ladybird fuzzy search | 8314 / 11982 | 8112 / 9784 | 2321 / 3779 | 7 | 3.50× / 2.59× |
| Ladybird numeric sort | 2305 / 2492 | 1891 / 1947 | 940 / 998 | 7 | 2.01× / 1.95× |

Chromium's first large adaptive search sequence took 326, 303 and 326 ms for the two local queries and first transfer. The six cached queries took 52–70 ms each. A user who stops after two queries sees no benefit. Ladybird also switched at 4,000 rows for fuzzy search, so that earlier set paid for its shared socket probe. Each size pays for its own data transfer. All eight guests passed result checks and the disconnect test.

## Method and failure cases

- Warm each list with the same untimed local query. Rotate execution order by seed. Rebuild replaces 40 elements, reuse batches changed text writes, and adaptive uses the same reuse logic. Read height once per update. Compare text after timing. Guest startup, fixture generation, paint, input scheduling and network page loading are excluded.
- Run two queries locally per operation and size. Probe only when the minimum of up to four recent local compute times exceeds 75 ms. Share two pings across sizes and use the second as the recurring cost. Switch above 2.5 times that cost and the 75 ms floor. These thresholds were tuned on this machine. An earlier eager probe with a lower threshold made a Chromium sort take 600 ms versus 408 ms locally.
- Prime the worker cache and answer the query in one exchange. Transfer only the seed and task metadata thereafter. Disable offload after two consecutive cached calls slower than the local estimate. Rejection, invalid shape or timeout triggers local recomputation. A separate forced decision after closing the socket tests fallback without influencing measured times.
- The worker accepts only fixed operations on a validated fixture. No guest source is evaluated. The router assumes serialized queries and immutable data. A real application would need cancellation, revision tracking, cache eviction and protection against stale responses.

## Separate isolation test

A standalone QuickJS WebAssembly test under Node ran the same fixed fuzzy search in a fresh runtime per size with 48 MiB memory, a 512 KiB stack and a three-second evaluation deadline. Checks covered unavailable browser and Node globals, separate global state, loop interruption and equality with the reference implementation. No third-party code was tested. These checks do not establish security for untrusted scripts.

Median times over six warm searches were 6.5, 354 and 1,456 ms for 80, 4,000 and 16,000 rows. Even without guest transport and layout the largest case was slower than local guest compute in both browsers. Stop pursuing this engine for this workload. A general script bridge still has to preserve synchronous DOM access, event order and site isolation.

## Reproduce

Use the repository dependencies and local arch-next.erofs image. Open /host-js/index.html and choose **Test adaptive routing**. Toggle typo-tolerant search off for the sort control.

```sh
PORT=19182 AGENT_LAB=1 IMAGE=arch-next.erofs node serve.mjs
```

In another terminal, with Node 24 and the [Ladybird prerequisites](alternative-browsers.md), run the following. The optional isolation package is separate from application dependencies.

```sh
node --test tools/host-js/*.test.mjs
lab=$(mktemp -d)
python3 tools/prepare-browser.py ladybird-50.2 "$lab/bird"
for pass in 1 2; do
  for app in chromium ladybird; do
    for workload in --fuzzy --sort; do
      node --experimental-wasm-jspi tools/host-js/node.mjs "$app" "$lab/bird" --adaptive "$workload"
    done
  done
done
npm ci --prefix tools/host-js/isolation --ignore-scripts
node tools/host-js/isolation/check.mjs
```

The next useful test is an application we control with repeated project searches. Compare cold and warm keystroke-to-visible-result latency, memory and correctness under edits against the best local implementation before considering a rollout.

## Follow-up — project search with edits

[Raw samples](benchmarks/host-js-project.jsonl) · [Driver](../tools/host-js/project.mjs) · [Guest](../tools/host-js/project.py) · [Worker](../tools/host-js/project-worker.mjs)

Use grep for one-off searches. For repeated searches in an already running tool, first try retaining the project in guest memory. Host JavaScript had the fastest warm queries but paid an extra 31 ms median to connect and populate the worker. The guest cache won the full 15-query sequence in all four trials.

| Path | First query ms | First five ms | All 15 ms | Warm query ms |
| --- | ---: | ---: | ---: | ---: |
| GNU grep per request | 32.56 | 84.58 | 171.60 | 8.24 |
| Persistent guest Python | 57.94 | 72.97 | 96.49 | 2.32 |
| Persistent host JS via vsock | 81.35 | 91.31 | 112.89 | 1.44 |

Four disposable 1 GiB, four-vCPU ARM64 guests on Apple M2, hosted by Node 24.24.0. Each received the same 113 committed .mjs files under site and tools at b2d432f. No user profile, writable host mount, network relay or live app session was used. This is a Node experiment. No production search, authentication or storage path changed.

Each literal query returns every matching file and line number once per matching line. Execution order rotates. An inserted marker at query seven and its removal at query eleven exercise explicit file refreshes and stale revision rejection. All 60 comparisons matched. Edits are known to the harness. A real application would need reliable change detection, permission checks, per-session cache disposal and cancellation before adoption.

Cumulative columns are medians of four totals. Sum the first N query samples per path. Add read for both caches, transfer for host, refresh for both and patch for host at each applicable edit. Warm is the pooled median of queries 2–15 excluding refresh. File creation, edits themselves, VM and interpreter startup, worker launch, change detection and rendering are excluded. Grep pays for process startup and output parsing each time. This comparison measures the strategies as implemented, including their different algorithms and runtimes. It does not isolate JS engine speed or measure typing latency.

From the repo root with arch-next.erofs and the pinned commit available, repeat four times with Node 24.

```sh
node --experimental-wasm-jspi tools/host-js/project.mjs
```

Next measure visible input latency in a disposable interactive session before adding a cache to any app. Preserve one-shot grep and keep the host path experimental.
