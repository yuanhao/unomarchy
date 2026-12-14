# Host JavaScript execution in Unomarchy

[Adaptive host execution, DOM reuse and isolation results](host-js-adaptive.md)

2026-12-14 · Research lab only · [Code](../tools/host-js) · [Browser medians](benchmarks/host-js-browser.csv) · [Node samples](benchmarks/host-js-node.jsonl)

**Use the host for expensive, self-contained operations when the application can cooperate. Keep the data near the computation.** A guest browser can ask the outer tab's JavaScript engine to do work, receive the result, and render it inside Linux. No additional browser tab opens for the requested work. No website code, cookies, or guest files are forwarded. The experiment uses one local page and two known functions.

## Browser-hosted trial

The in-app browser ran unkernel, a Linux guest with headless Chromium and an ordinary host Web Worker. The guest generated rows, filtered and sorted them or computed edit distances for a misspelled title, and used the first 40 results to replace a list. Every mode forced layout in guest Chromium. The table shows the second fresh boot. Times are median milliseconds per query after warm-up. Ratios show both boots.

| Task | Rows | In guest | Send all | Cached | Preload once | Cached speedup, runs 1 / 2 |
|---|---:|---:|---:|---:|---:|---:|
| Numeric sort | 80 | 43.2 | 73.1 | 73.7 | 15.4 | 0.59× / 0.59× |
| Numeric sort | 4,000 | 50.7 | 83.9 | 65.0 | 85.8 | 0.74× / 0.78× |
| Numeric sort | 16,000 | 68.8 | 140.6 | 62.2 | 139.2 | 1.04× / 1.11× |
| Fuzzy search | 80 | 48.3 | 70.9 | 70.3 | 112.3 | 0.74× / 0.69× |
| Fuzzy search | 4,000 | 104.2 | 85.5 | 67.3 | 87.3 | 1.66× / 1.55× |
| Fuzzy search | 16,000 | 209.5 | 149.3 | 61.7 | 134.0 | 3.29× / 3.39× |

A ratio below one means the host path was slower. Cached results exclude loading the data once. For example, on the second boot, the 4,000-row fuzzy search saved about 37 ms per query after an 87 ms transfer. Roughly three repeated queries would pay for that transfer if those medians held. The 16,000-row sort saved only 6.6 ms after a 139 ms transfer. Repeated small requests would make a poor substitute for a local JavaScript engine.

## Node-hosted cross-check

The host here is a Node 24.24 worker thread on an M2. Ladybird 2026.50.2 ran in a headless Wayland compositor and Chromium 159 ran in its own headless mode. Compare each browser to its own baseline. This uses the same fixed fuzzy search, a persistent connection and 18 samples per row pooled from three clean guests. Each guest was configured with four CPUs and 2 GiB of RAM.

| Guest | Rows | Local ms | Send all ms | Cached ms | Ping ms | Local ÷ cached |
|---|---:|---:|---:|---:|---:|---:|
| Chromium | 80 | 60.25 | 74.15 | 72.55 | 28.70 | 0.83× |
| Chromium | 4,000 | 118.90 | 92.45 | 69.90 | 26.10 | 1.70× |
| Chromium | 16,000 | 223.25 | 165.65 | 70.85 | 27.05 | 3.15× |
| Ladybird | 80 | 73.90 | 79.20 | 79.55 | 13.80 | 0.93× |
| Ladybird | 4,000 | 328.15 | 100.30 | 76.55 | 12.25 | 4.29× |
| Ladybird | 16,000 | 1,149.40 | 175.35 | 92.30 | 14.15 | 12.45× |

The raw file also includes one exploratory numeric-sort run per browser with each of HTTP and a persistent WebSocket. The first HTTP pilot predates the separate compute timing fields. WebSocket reduced the 16,000-row Ladybird median ping from 23.8 to 12.0 ms in that pilot. The Linux Python adapter, JSON serialization, virtual sockets, worker messaging and scheduling all contribute to latency. This is not a minimum possible bridge cost.

## How it works

The guest page calls a loopback-only Python service. The service forwards one length-prefixed request over an unkernel virtual socket to the outer runtime. A dedicated worker accepts only the benchmark's predefined operations and generated data. The guest owns DOM changes and layout throughout. The comparison rotates execution order and checks all 40 returned strings in order against both other paths. Each size has one warm-up and six timed queries. The preload and ping are measured separately. The clock is the guest page's performance.now. No paint, network fetch, desktop presentation, first boot or browser startup is included.

Direct host execution saves the cost of translating ARM64 instructions. For a cached job, only the operation, dataset size, query seed and mode travel out, and 40 results return. The send-all mode serializes and validates every row each time. This is a fixed, cooperative benchmark. It provides no transparent acceleration to the stock browsers, YouTube or arbitrary web pages.

## Why this cannot simply replace LibJS

The [2026.50.0 LibJS build script](https://github.com/LadybirdBrowser/ladybird/blob/57ec557d3d55b4c59cde392bec02949a0eae32de/Libraries/LibJS/Rust/build.rs#L65-L95) requires 64-bit little-endian targets and selects x86-64 or AArch64 assembly for the interpreter. I tested its isolated target selection function with placeholder enum definitions. Wasm32 failed the pointer-width check. Wasm64 failed architecture selection. This was a build-target probe, not a full LibJS build. Disabling the optimizing JIT still leaves the interpreter backend to port. The earlier [Wasm tokenizer](ladybird-live.md) is a separate component.

Page JavaScript often reads layout immediately after changing an element, receives synchronous callbacks and shares objects with the DOM. A [Web Worker](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers) cannot directly manipulate that DOM. Forwarding each access over this bridge would add latency and introduce event-ordering and object-lifetime problems. Executing unknown guest scripts under the host application's origin would also expose host capabilities. The lab accepts data only and has no script evaluation endpoint.

The most useful next target is an existing asynchronous operation with a large input and small output, such as ranking a command palette or searching a guest project index. Profile the real application's local implementation, update the cached index incrementally, isolate it per guest and invalidate it on changes. Compare keystroke-to-visible-result latency and memory, including cold requests. Keep local execution for cheap work and as a fallback. A general browser integration would additionally require per-site isolation and explicit handling of browser APIs.

## Reproduction

From the repository root with installed dependencies and arch-next.erofs, run the browser lab using the local development server. Open /host-js/index.html and choose Compare fixed paths. Uncheck the fuzzy mode to test numeric sorting. The lab is available only with AGENT_LAB enabled.

```sh
PORT=19181 AGENT_LAB=1 IMAGE=arch-next.erofs node serve.mjs
```

For the Node trials use Node 24 with JSPI and the [pinned guest package preparation](alternative-browsers.md). Each invocation starts a fresh guest. Drop --fuzzy for the numeric sort and add --http to test the HTTP path.

```sh
node --test tools/host-js/worker.test.mjs
lab=$(mktemp -d)
python3 tools/prepare-browser.py ladybird-50.2 "$lab/bird"
for app in chromium ladybird ladybird chromium chromium ladybird; do
  node --experimental-wasm-jspi tools/host-js/node.mjs "$app" "$lab/bird" --fuzzy
done
```
