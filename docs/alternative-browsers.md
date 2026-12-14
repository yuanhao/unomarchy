# ARM64 browser trials in Unomarchy

2026-12-14 · Research branch only

[Follow-up with live websites and the Wasm tokenizer](ladybird-live.md)

**Try Ladybird as an optional guest browser. Keep Chromium as the default.** Ladybird ran inside ARM64 Linux, showed the local document and responded to input. It merits a real-site trial before investing in a Wasm port or changing the shipped image.

## Results

[Raw runs](benchmarks/arm64-browsers.jsonl) · [Benchmark](../tools/bench-browsers.mjs) · [Summary script](../tools/summarize-browsers.py)

Three fresh guests per browser in the first test. Times are medians across launches for startup and the loop, and across 15 events per browser for input. These are small samples on one machine.

| Local page | Chromium | Ladybird |
|---|---:|---:|
| First window | 9.17 s | 3.12 s |
| Page ready including script | 10.28 s | 4.84 s |
| Cold integer loop and layout check | 881 ms | 42 ms |
| Incremental guest PSS | 405 MiB | 177 MiB |
| Key to title update | 265 ms | 25 ms |
| Wheel to title update | 251 ms | 50 ms |
| Slowest wheel response | 385 ms | 486 ms |

The median key and wheel responses were 10.6× and 5.0× faster in Ladybird respectively. Guest memory rose about 56% less. All six launches completed five keystrokes and reached the expected 600 px after five wheel steps. Ladybird's third run took 7.95 s to readiness, compared with 4.27 and 4.84 s earlier. Its 486 ms wheel stall in that run deserves further profiling. The cold loop varied from 208 to 1,241 ms in Chromium and 33 to 120 ms in Ladybird. It cannot predict whole-site JavaScript performance.

### After 15 seconds with extra scroll work

Two more fresh guests per browser, with ten events of each kind per browser. All four runs reached the expected positions.

| Median | Chromium | Ladybird |
|---|---:|---:|
| Incremental guest PSS | 398 MiB | 175 MiB |
| Key to title update | 269.5 ms | 17.5 ms |
| Wheel to title update with 100 style changes | 290.5 ms | 64.5 ms |

The 4.5× difference in median wheel response persisted with more work in the handler. This measures JavaScript style assignment and title propagation. Painting can happen later. Chromium took 16.19 s and 4.93 s to become ready in these two runs. That spread makes startup ratios particularly unreliable. A future study should record host load, confirm identical rendered content and measure frame presentation separately.

## Other browsers

NetSurf displayed the static title after 3.33 s with about 72 MiB of added guest PSS. It never produced the JavaScript readiness marker during the five-second observation after that title. The page uses modern syntax. This test cannot distinguish an unsupported API, syntax, slow execution or a disabled script setting. Treat NetSurf as a candidate for static reading only until proven otherwise.

Epiphany opened a window after 16.28 s but did not show the fixture title within the next minute. Offline filter downloads failed in the log. This alone does not establish why the page stalled. A separate diagnostic run requested software rendering, disabled DMA-BUF and used an empty filter list in the disposable guest. This retry reached the JavaScript checkpoint in 28.25 s with about 310 MiB of added PSS. Neither the first key nor the first wheel step produced the expected title within three seconds. Focus, rendering, slow processing or title propagation could explain the missing signals. There is no comparable input result.

## Decision and next checks

Keep the trial opt-in. The pinned Ladybird package alone is 112 MiB compressed and expanded to roughly 287 MiB in this lab. An on-demand package would avoid adding that download to every desktop. Test the launcher in a fresh guest with the relay connected, including DNS, TLS, redirects, file downloads, clipboard and normal window management. Compare the same public documentation, a GitHub repository and a YouTube watch page in both browsers. Record successful interactions, failures, time until a usable page, input-to-visible-frame latency and memory after repeated navigation. Check recovery after disconnecting and reconnecting the relay. Keep Chromium available throughout.

These short offline trials say nothing conclusive about video, account sign-in, site compatibility, stability over long sessions or unrelated guest apps. No real-site speedup or general ARM64 speedup follows from them.

## Method

The harness boots a clean unkernel guest for each launch and drives real Linux browsers over wland. It runs under Node 24.24.0 with JSPI on an Apple M2, four guest CPUs, 1536 MiB guest memory, Omarchy 4.6.1 and the local arch-next.erofs image. The compositor has a 1024 × 768 output. After readiness the harness requests a 720 × 460 tiled window. No external website, network relay or host browser is involved.

Chromium 159.0.8154.58-3 comes from the image. Ladybird 2026.50.0-1, NetSurf 3.11-13 and Epiphany 51.3-1 with WebKitGTK 2.54.3 come from that image's pacman databases. The latter three run from an ephemeral overlay populated before launch. This warms file caches and may favor them on startup. Chromium uses Wayland, software rendering, incognito and instant scrolling. Ladybird uses a private window because [this release opens its welcome tab first](https://github.com/LadybirdBrowser/ladybird/blob/2026.50.0/Libraries/LibWebView/Application.cpp) on a fresh regular profile. An initial regular launch showed Welcome. No sandbox was deliberately disabled.

- **Ready** measures host wall time from the launch command through the page's load handler, layout check and checksum. It includes a shell and D-Bus session. It excludes boot and package preparation. The first window and first matching title are separate fields in the raw data. Neither establishes first paint.
- **Loop** measures a single cold million-iteration integer sum plus layout check with the page clock. The checksum must match. This microbenchmark is sensitive to startup contention and compiler behavior.
- **Memory** is the change in summed proportional set size (PSS) across readable guest processes, sampled before launch and before input. Shared pages are apportioned. It includes helper services and excludes host VM overhead. It is neither a peak nor a long-term idle measurement.
- **Key** measures from sending a Wayland A key to observing the expected input value in the window title. **Wheel** measures one wheel step to the scroll handler's title update. The harness polls every 5 ms, pauses between events, and checks positions after 600 ms. Both measure event response including title propagation. Neither measures pixels reaching the display, smoothness during continuous scrolling or input throughput.
- Each page has an input and 500 paragraphs. The second workload waits 15 seconds after resizing and changes 100 paragraph colors in each scroll handler. The first waits 1.5 seconds and only updates the title. Compare browsers within each workload. Both the delay and page behavior change between workloads.

## Reproduce

Use the repository dependencies, Node with JSPI, Python 3, curl, bsdtar and the same ARM64 image. Only mount a dedicated directory containing a trusted payload. The harness extracts it as root inside a disposable guest. No package is installed on the host. The [package list](../tools/browser-packages.json) records URLs and SHA-256 digests from the guest's pacman sync databases. The mirrors may rotate old versions. If needed supply an existing archive directory with `--cache DIR` to the preparation script.

```sh
lab=$(mktemp -d)
for app in ladybird netsurf epiphany; do
  python3 tools/prepare-browser.py "$app" "$lab/$app" || exit 1
done
for app in chromium ladybird ladybird chromium chromium ladybird netsurf epiphany; do
  node --experimental-wasm-jspi tools/bench-browsers.mjs "$app" "$lab/$app" >> "$lab/results.jsonl"
done
for app in ladybird chromium chromium ladybird; do
  node --experimental-wasm-jspi tools/bench-browsers.mjs "$app" "$lab/$app" --busy --settled >> "$lab/results.jsonl"
done
node --experimental-wasm-jspi tools/bench-browsers.mjs epiphany "$lab/epiphany" --offline-webkit >> "$lab/results.jsonl"
python3 tools/summarize-browsers.py < "$lab/results.jsonl"
```

To refresh the lock, run `pacman -Sp --print-format '%n|%f|%h|%s|%r|%l'` separately for ladybird, netsurf and epiphany in the clean guest. Review dependencies and hashes for the new image before changing the lock. Extracting packages skips pacman hooks. The harness refreshes the dynamic linker cache and GLib schemas. Packaging issues remain a possible explanation for incomplete tests.

## Would a direct WebAssembly build help?

A direct build could avoid translating the ARM64 instructions of the code moved into Wasm. I found no turnkey browser-hosted target in the [upstream build](https://github.com/LadybirdBrowser/ladybird/blob/2026.50.0/CMakeLists.txt). This was a source review. No direct build was benchmarked.

[Ladybird separates UI, rendering, network and other services into processes](https://github.com/LadybirdBrowser/ladybird#architecture). A browser-hosted build would need isolation and IPC for those services, graphics and input integration, storage, and a network bridge. [Browser Wasm has no direct TCP access](https://emscripten.org/docs/porting/networking.html). Fetch alone imposes cross-origin restrictions. A port would still need a deliberate way to support arbitrary sites with the user's relay. Dropping process isolation or opening an external host tab would change the product.

A bounded experiment would compile one self-contained parser or layout workload, run identical inputs through ARM64 and direct Wasm, check identical output, and include data transfer costs. First profile a real guest session to establish that this component takes enough time to matter. Even eliminating a component consuming 20% of wall time would cap the overall speedup at 1.25×.
