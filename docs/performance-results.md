# Performance candidate results

15 December 2026 · [Test guide](performance-candidate.md) · [Earlier research roadmap](https://github.com/yuanhao/unomarchy/blob/49a8b8e/docs/performance-roadmap.md)

**Recommendation.** Keep direct binary reads, shell reuse and resize pacing in the candidate. Keep instant scrolling, input-aware deferral, the diagnostics badge and compression optional. Keep the current ARM64 engine and Linux Chromium. This branch is ready for hands-on comparison. It has not been approved for deployment.

## What to try

Start at [/try](http://127.0.0.1:19186/try) on the local candidate server. Close each desktop or go back before starting another. All four links use disposable guests. Files in them disappear on close.

1. **Try the candidate.** Open a terminal, type, switch workspaces and resize windows. Launch Chromium with Alt+Shift+B. This preset enables instant scrolling and the gzip filter. It uses the same server's local relay.
2. **Race two compressors.** The offline demo creates 4 MiB of sample data and measures each implementation five times. GNU gzip decompresses each archive and cmp compares the bytes. The first pair warms the code. A visible in-app browser run on the test Mac measured **248.3 → 45.5 ms** for compression, a **5.46× speedup**. All ten archives passed verification. Results will vary.
3. **Type and scroll offline.** The desktop starts Linux Chromium on 16,000 generated rows. Type lake to get 2,000 matches, scroll, toggle fullscreen and change workspaces. This is a stress fixture for normal guest JS. It uses no application-specific host acceleration.
4. **Compare earlier settings.** This uses the same candidate with Base64 asset transport, immediate resizing and ordinary scrolling. It retains shell improvements and the faster Base64 decoder. For a strict control use the main revision from the [test guide](performance-candidate.md) on another local origin.

The optional badge reports the latest key to the next commit of the focused Wayland window, using the last 60 accepted samples. Multiple keys can share one redraw. An unrelated redraw may end a sample. Missing commits after 1.5 seconds are omitted. Use it for orientation only. It cannot measure physical display latency. Click to dismiss it. The probe records durations in memory without keystroke contents.

## Which changes made a difference?

### Asset transfer

The original path ran Base64 inside emulated Linux, moved the encoded string, decoded it in JavaScript and rebuilt a typed array one byte at a time. The new path requests binary output from the SDK and reads at most two fonts concurrently. Remaining Base64 consumers use native decoding where available. Desktop script input uses stdin. Overlapping theme refresh requests now share a single pending refresh with at most one trailing request at a time.

| Median transfer | Previous | Candidate | Ratio |
| --- | ---: | ---: | ---: |
| Main font set | 138.00 ms | 7.11 ms | 19.4× |
| Additional font set | 169.11 ms | 7.64 ms | 22.1× |
| 4 MiB test wallpaper | 211.10 ms | 12.19 ms | 17.3× |

[Raw file reads](benchmarks/candidate-assets.jsonl) cover the actual packaged font lists and a generated zero-filled wallpaper file. Each group checks SHA-256 for each present file and the positions of missing files. The image lacked Medium and SemiBold in both paths. The wallpaper test excludes image decoding. These transfer ratios do not apply to total startup time, application execution or website loading.

### Explicit pipe acceleration

In a disposable desktop with `keep=0&boost=1`, a guest program can request **uno-gzip**. It uses the browser's streaming compression APIs. It does not expose a general script runner or require a new package in the guest image. Any program that can invoke the command can opt in. Normal gzip and other Linux tools are unchanged.

```sh
set -o pipefail
printf 'hello\n' | uno-gzip | uno-gzip -d
```

The filter accepts stdin and stdout only. Use `-d` for one gzip member. It does not promise full GNU gzip option, multi-member, metadata or compressed byte parity. Use GNU gzip for those cases. The uncompressed side is limited to 32 MiB and the packed side to 32 MiB plus 64 KiB. At most two calls per VM run at once with a 60-second timeout and guest cancellation. The handler reads pipe bytes, arguments, terminal flags and the cancellation signal. It does not access the host filesystem, execute guest scripts in the page or read the environment metadata provided by the SDK. No file paths, cookies or credentials are required. Only pass data you intend the host browser to process.

On unsupported browsers the command is absent and the desktop displays a notice. Check `command -v uno-gzip` before selecting it. Pi's restricted PATH required `/run/kw/bin/uno-gzip`. Choose GNU gzip up front for unsuitable inputs. A failure can leave partial output. Write to a temporary file and verify it before publishing. No automatic replay or replacement of binaries occurs.

| [Guest pipeline](benchmarks/candidate-filter.jsonl) | GNU gzip | Stream filter | Ratio |
| --- | ---: | ---: | ---: |
| Compress 4 MiB of generated logs | 232.33 ms | 35.60 ms | 6.53× |
| Decode logs | 68.21 ms | 18.46 ms | 3.69× |
| Compress 4 MiB of seeded random data | 666.95 ms | 86.57 ms | 7.70× |
| Decode random data | 45.35 ms | 26.66 ms | 1.70× |

The browser API chooses its own compression settings. GNU gzip used level 6 and omitted timestamps. Timing includes shell dispatch and file transfer. The two encoders can produce different sizes. Each round checks decompressed bytes. Invalid options, truncated input, output expansion and oversized inputs were also rejected in Linux.

| [Running Pi session](benchmarks/candidate-pi.jsonl) | Stock | Explicit filter | Faster pairs |
| --- | ---: | ---: | ---: |
| GNU grep control | 33.60 ms | 33.41 ms | 4/8 |
| Compression | 298.58 ms | 58.47 ms | 8/8 |
| Decode and compare | 107.83 ms | 56.19 ms | 8/8 |
| Full local workflow | 725.45 ms | 428.40 ms | 8/8 |

The complete workflow took **40.95% less time** by the ratio of pooled medians. Pi 1.8.0 ran in offline RPC mode. Each workflow searches a generated TypeScript file, edits a record, checks the new count, compresses, decodes, compares, checks the Git diff and restores the original. The session ID is checked after each round. No inference, API call, real account or saved profile was involved. Claude Code, Codex and OpenCode have no measured end-to-end gain from this change.

### What stayed experimental

The earlier [four-worker prototype](https://github.com/yuanhao/unomarchy/blob/49a8b8e/docs/input-load.md) controlled synthetic CPU workers. In this branch `pace=input` instead delays the **start** of selected shell work during input. It leaves already running programs alone. It waits for 160 ms of quiet with a 1.2 second maximum delay, or four seconds for optional browser warm-up. Background work includes secondary fonts, version metadata, scheduled icon reloads and periodic theme checks. Focus, explicit launches and user commands proceed normally.

The [fixed-work test](benchmarks/candidate-pace.jsonl) submitted the version and font reads after a trigger key. Each condition measured 80 subsequent keys per app across two boots. A unique pixel confirmed each input. A headless compositor took screenshots, with no host display or internet involved.

| Key to verified pixel | Immediate median | Deferred median | Immediate p95 | Deferred p95 |
| --- | ---: | ---: | ---: | ---: |
| Foot | 7.27 ms | 10.13 ms | 17.46 ms | 13.44 ms |
| Chromium | 34.30 ms | 33.62 ms | 40.61 ms | 38.30 ms |

Background completion rose from 270 to 897 ms in the Foot test and 265 to 1,101 ms in Chromium. The typical Foot keystroke regressed. This tradeoff did not earn a place in the recommended links. Rolling out the earlier synthetic result as a general scheduler would overstate what was measured.

## Two-hour stability run

**One uninterrupted Linux guest completed 241 cycles in two hours with no crashes or failed checks.** Each cycle switched focus between Foot and Chromium, verified five keys in each window against expected pixels, reread the launcher versions and secondary font set, compressed 1 MiB of random data, and checked both GNU and accelerated decoding against the original. The first and last cycles started 7,200 seconds apart. The longest interval between starts was 30.006 seconds. [Raw observations](benchmarks/candidate-soak.jsonl) include each key and the process resident memory sample at each cycle.

| App | Verified keys | Median | p95 | p99 | Worst |
| --- | ---: | ---: | ---: | ---: | ---: |
| Foot | 1,205 | 6.99 ms | 19.30 ms | 26.01 ms | 33.64 ms |
| Chromium | 1,205 | 35.28 ms | 46.30 ms | 50.77 ms | 181.42 ms |

This is a periodic mixed workload in a 2 GiB guest with software rendering, Node and the headless Wayland compositor. The input fixture updates a small rectangle. Latencies include screenshot checks and exclude physical display presentation. They are absolute timings without a paired stock control. Memory peaked at 1,330 MiB among samples and ended at 449 MiB. The periodic sample cannot exclude short-lived spikes. A separate visible browser run is still needed for long-term GPU stability.

## Verification and release gates

The visible in-app browser ran the archive demo, opened Foot, accepted typing, opened Linux Chromium, filtered the offline page to 2,000 matches, scrolled, toggled fullscreen and retained the search and scroll position across workspace changes. These were smoke checks. They do not establish hardware GPU performance. The responsive badge observed a 393 ms sample on the first offline search burst, so heavy guest JS remains a source of visible delay.

**Network limitation.** The built-in relay accepted the connection, but the development server process could not resolve public hostnames. GitHub did not finish loading. The desktop now distinguishes a connected relay from successful internet access. Check DNS in the environment hosting the relay before using online tests. The offline demos need no relay. No network restrictions or origin checks were relaxed.

All 26 focused candidate tests passed. The standalone Playwright process previously failed macOS Mach service registration. Visible browser checks do not replace the full end-to-end suite. Verify the default persistent profile on a disposable test origin, clipboard, real HTTPS browsing, long-running visible GPU rendering and a wider range of machines before a merge. No production or main branch change is part of this candidate.

## Reproduce the results

Use a matching Linux image, Node 24.24.0 with JSPI and installed dependencies. The measured Mac used Apple M2, four guest CPUs and unkernel e33fa0c. Set up a second checkout of the [research fixtures](https://github.com/yuanhao/unomarchy/tree/49a8b8e) and prepare the [pinned agent pack](https://github.com/yuanhao/unomarchy/blob/49a8b8e/docs/agent-performance.md) only for the Pi run. Set RESEARCH to that checkout and PACK to the directory containing the verified binary. No external fixtures are needed to summarize the checked-in data.

```sh
node tools/candidate-summary.mjs
node tools/soak-summary.mjs
node --test test/{runtime,candidate,filters,tiler,relay,resize-flow,scroll-option}.test.mjs

lab=$(mktemp -d)
for order in --forward --reverse; do
  node --experimental-wasm-jspi tools/bench-assets.mjs "$order" >> "$lab/assets.jsonl"
  node --experimental-wasm-jspi tools/bench-filter.mjs "$order" >> "$lab/filter.jsonl"
  node --experimental-wasm-jspi tools/bench-filter-pi.mjs "$PACK" "$RESEARCH" "$order" >> "$lab/pi.jsonl"
  node --experimental-wasm-jspi tools/bench-pace.mjs "$order" >> "$lab/pace.jsonl"
done
# Separate two-hour run
node --experimental-wasm-jspi tools/bench-pace.mjs --soak > "$lab/soak.jsonl"
node tools/soak-summary.mjs "$lab/soak.jsonl"
```

Each transfer, filter and Pi comparison has two separate guest boots. Each boot alternates order, excludes a warm-up pair and measures four pairs. The second boot reverses the initial order. Ratios divide pooled medians. Treat these small, controlled runs as screening evidence. The browser demo is independent. Revisit the [longer-term engine work](https://github.com/yuanhao/unomarchy/blob/49a8b8e/docs/arm-decode-time.md) only after a compatible SDK update.
