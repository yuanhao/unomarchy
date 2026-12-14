# Ladybird in the ARM64 guest and a direct WebAssembly experiment

2026-12-14 · Research branch · [Prior local-page trials](alternative-browsers.md)

**Keep Chromium available by default.** Ladybird is promising for reading and some interactive pages. The [earlier offline results](alternative-browsers.md) did not predict live page performance. Direct Wasm works for a real part of Ladybird, but that part accounts for too little time on its own to justify replacing the browser.

## Live pages through the relay

The test launched Linux applications in disposable, four-CPU, 2 GiB ARM64 guests on an Apple M2. Each used its own private profile. Node 24.24 with JSPI ran unkernel and a 1024 × 768 wland compositor. I inspected the compositor captures before and after sending input. No external host tab rendered these sites.

| Page | Ladybird 2026.50.0 | Chromium 159 | Observed behavior |
|---|---:|---:|---|
| [Unomarchy on GitHub](https://github.com/yuanhao/unomarchy) | 14.6 s | 15.8 s | Both showed the repository and scrolled down the file list. Some commit details loaded later. |
| [Linux on Wikipedia](https://en.wikipedia.org/wiki/Linux) | 16.5 s | 12.5 s | Both showed the article. Ladybird scrolled to Overview. A donation banner appeared in Chromium. |
| [React Quick Start](https://react.dev/learn) | 16.1 s | 8.3 s | Both showed the guide and scrolled to code examples. |
| [YouTube watch page](https://www.youtube.com/watch?v=aqz-KE-bpKQ) | 19.2 s | 15.2 s | Both reached the player. Parts of the page were still placeholders. |

These are single exploratory runs, in the order recorded in the [raw trials](benchmarks/live-sites.jsonl). Times start just before launch and stop at the first qualifying sample of pixel variation below the toolbar after a title match. The harness samples roughly once a second. A URL can match the GitHub expression before the final title. Controls and loading placeholders can trigger the image check. A screenshot taken eight seconds later was used to verify what rendered. **These numbers do not measure completed loads, first meaningful paint or time to interaction.** Network variance, page variants, native window sizes, package caches and unrelated host load all matter. Some later functional runs overlapped. Do not rank browsers by those timings.

### Interaction checks

- **[TodoMVC React](https://todomvc.com/examples/react/dist/).** The client-side app loaded in Ladybird 2026.50.2 and Chromium. Sending the keys for `test` then Enter created a visible item and changed the counter to one item left in both. This tests live JavaScript rendering and state changes without a login.
- **React search.** Ctrl+K opened search in both browsers. Both accepted `state`. The first run omitted the Algolia endpoints from the lab allowlist, so both showed no results. With those endpoints included, Ladybird 2026.50.2 displayed suggestions while Chromium returned state-specific results. The fixed capture delay may have caught different stages of the query. This verifies the UI and keyboard input, with incomplete evidence for equivalent results.
- **YouTube.** In Chromium the K shortcut advanced from the poster to an animated film frame with the tab's audio indicator active. No frame rate or audio quality was measured. In Ladybird 2026.50.0 the window disappeared after the playback attempt. The log ended in a verification failure at [Application.cpp line 2449](https://github.com/LadybirdBrowser/ladybird/blob/2026.50.0/Libraries/LibWebView/Application.cpp#L2449). This path terminates the browser after repeated compositor crashes while already painting on the CPU. The first fault remains unknown. With Omarchy's 2026.50.2 package and the expanded endpoint list, the K shortcut left the poster visible at the last capture. The version and network permissions both changed, so this cannot establish a fix.

A second 2026.50.2 run clicked the player directly. YouTube eventually displayed a consent prompt. In a separate fresh trial I clicked Play, scrolled the prompt, rejected optional cookies and checked the player again. The page showed recommendations and the video title, but the player reported an error. The log showed a TCP refusal for the bare youtube.com hostname, which was missing from the initial expanded list.

I added the bare hostname for the final 2026.50.2 recheck. The test log recorded no TCP destination refusals in that run. After clicking the visible Play control, the window disappeared before the next check. The guest reported repeated compositor crashes and the same Application.cpp:2449 failure. This reproduces a stability problem across two package versions. It does not isolate a decoder, memory limit, emulator fault or site bug. The next diagnostic should collect the first compositor termination reason and guest memory pressure before automatic restarts. A title match in the raw logs is never a playback assertion.

### Test network

The workspace's normal DNS lookup failed for the four public hosts. The lab used the project's loopback Wisp relay with an ephemeral origin and the configured HTTPS proxy for outbound CONNECT and DNS. The dedicated test process limits destinations to a fixed list on TCP 443. TLS remains between the guest browser and destination through the tunnel. There was no change to the production relay, persistent settings, or LAN permissions. This exercises the guest, Wisp transport and live public endpoints. It does not validate normal direct DNS on a user's machine.

The [relay adapter](../tools/site-relay.mjs) records requested and connected tunnels. A successful tunnel does not prove that the page loaded. Some streams were intentionally refused, including UDP and analytics. The initial allowlist excluded some third-party assets. The expanded run added the observed search hosts and extra asset hosts. The guest browser's network environment may differ from an unrestricted desktop. The harness uses a placeholder only to route the test connection through Wisp's IP-based interface. With HTTPS_PROXY set, the actual destination is resolved by the configured proxy. The placeholder is never dialed.

## What actually runs in Wasm

The [build script](../tools/ladybird-wasm/build.py) compiles Ladybird's [HTML tokenizer](https://github.com/LadybirdBrowser/ladybird/tree/57ec557d3d55b4c59cde392bec02949a0eae32de/Libraries/LibWeb/HTML/Parser/Rust) and supporting Rust modules from the 2026.50.0 source. The upstream tokenization state machine, entity table generator and scanning code run directly. The harness omits C++ header generation and uses upstream's standalone test configuration for name storage. It compiles the same Rust wrapper for wasm32 and static Linux ARM64. The Wasm module is 165,524 bytes, has zero host imports, and runs without a VM or relay. The generated self-contained HTML demo processed 228,889 UTF-16 units from 5,000 generated rows into 118,890 tokens including EOF in 3.4 ms median in the in-app browser.

### Component timings

| Separately fetched HTML | ARM64 in unkernel | Direct Wasm | Ratio | Time saved |
|---|---:|---:|---:|---:|
| GitHub | 56.93 ms | 6.85 ms | 8.31× | 50 ms |
| Wikipedia | 125.69 ms | 8.31 ms | 15.12× | 117 ms |
| React | 34.88 ms | 2.23 ms | 15.65× | 33 ms |
| YouTube | 286.43 ms | 26.83 ms | 10.68× | 260 ms |

[Raw samples and input digests](benchmarks/ladybird-tokenizer.jsonl) · [Comparison code](../tools/ladybird-wasm/compare.mjs)

Each row compares the same UTF-16 input after one warm-up and five timed repetitions per target. This run took place after the initial live trials with no other browser benchmark running. Medians use host performance.now for direct Wasm in Node and guest Instant for the emulated binary. Wasm includes copying the JavaScript string into linear memory, and both paths clone the input before scanning. File IO, network, startup, UTF-8 decoding, module instantiation and a production guest-to-host bridge are excluded. Inputs were fetched separately with curl and may vary from the browser responses. Responses are not committed.

Counts and a rolling checksum agreed on every run. The checksum covers token kind, character code point, tag ID, attribute count and self-closing flag. It omits attribute values, some names and other payloads. This is a regression signal, not a proof of equivalence. There is no tree builder to select special parsing states for script or raw text. In particular a script-heavy file may produce a different token sequence in a real browser.

### Decision

This is a working tokenizer demo. A complete browser needs DOM construction, CSS, layout, fonts, JavaScript execution, painting, input, media, storage, IPC, networking and site isolation. [Ladybird's process design](https://github.com/LadybirdBrowser/ladybird#architecture) and [browser networking limits](https://emscripten.org/docs/porting/networking.html) make that a substantial port. Nothing in this trial changes the shipped browser or accelerates it automatically.

Next, profile actual guest time in JavaScript, layout and CPU painting on the slow live pages. Select a high-cost unit with coarse inputs and outputs. A parser that exchanges every token with an emulated caller can lose its gain to bridge overhead. Measure end-to-end including transfers and require matching page behavior. For example, even a 15× improvement to a stage consuming 5% of wall time would improve the whole page by only about 5%. Keep the Chromium fallback while investigating compositor stability.

## Reproduce

From the repository root, use the same arch-next.erofs and installed Node dependencies as the [offline harness](alternative-browsers.md). Each live call needs a fresh Node process. The relay adapter is scoped to the benchmark process. Use a disposable directory and only verified package payloads. Omarchy's 2026.50.2 package is pinned separately in [browser-packages.json](../tools/browser-packages.json). The original clean image's database pinned 2026.50.0. Use the updated build for new trials.

```sh
lab=$(mktemp -d)
python3 tools/prepare-browser.py ladybird-50.2 "$lab/bird"
for browser in ladybird chromium; do
  for site in github wiki react youtube todo; do
    node --experimental-wasm-jspi tools/bench-sites.mjs "$browser" "$site" "$lab/bird" "$lab/$browser-$site" --interact --expanded >> "$lab/sites.jsonl"
  done
done
```

Omit both switches to run the original scroll checks. Use --interact alone to reproduce the first restricted search and playback attempts. For interactive diagnosis, --inspect accepts shot, scroll, click X Y and done on standard input and writes a numbered capture after each step. The optional --player-click flag with --interact targets the observed play button in this exact Ladybird layout. Only use it with a matching layout. Screenshots are written to the output prefix for visual inspection. A matching title alone does not count as a pass.

### Build and open the Wasm demo

Rust 1.94.0, Python 3, curl and a host Rust compiler are needed. Source digests are pinned in [sources.json](../tools/ladybird-wasm/sources.json). Standard rustup installations can use the following commands. HOST_RUSTC and RUSTC may point to separate host and cross compilers. This run used a temporary standalone Rust distribution with rust-lld for the cross builds.

```sh
rustup target add wasm32-unknown-unknown aarch64-unknown-linux-musl
lab=$(mktemp -d)
python3 tools/ladybird-wasm/build.py "$lab" --arm
```

Open the generated tokenizer-demo.html directly. No server is needed. The demo embeds the compiled module, upstream license and notices. Omit --arm and the Linux target for a demo-only build. To compare both binaries on fresh public HTML without retaining any account data, use the following commands with the same build directory.

```sh
curl -fsSL https://github.com/yuanhao/unomarchy -o "$lab/inputs/github.html"
curl -fsSL https://en.wikipedia.org/wiki/Linux -o "$lab/inputs/wiki.html"
curl -fsSL https://react.dev/learn -o "$lab/inputs/react.html"
curl -fsSL 'https://www.youtube.com/watch?v=aqz-KE-bpKQ' -o "$lab/inputs/youtube.html"
node --experimental-wasm-jspi tools/ladybird-wasm/compare.mjs "$lab"
```

Keep each input below four million UTF-16 units. The script compares a summary of tokens in each run and fails on a mismatch. For repeatability retain the same files locally, since pages vary over time.
