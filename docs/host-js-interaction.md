# What host JavaScript can accelerate

15 December 2026 · [Earlier search experiments](host-js-adaptive.md) · [Key samples](benchmarks/host-js-keys.jsonl) · [Pi samples](benchmarks/host-js-pi.jsonl) · [Offline startup](benchmarks/host-js-agent-startup.jsonl)

## Decision for self-installed software

Keep default execution in Linux. The current lab knows the operations it may delegate. A timing policy can choose where a registered operation runs. It cannot infer whether an arbitrary function in an installed program depends on closures, sync filesystem calls, the DOM, cookies, or process state. The benchmark forces both paths for comparison. It does not accelerate a stock installation.

Do not maintain an app-name routing table. For unmodified Linux apps prioritize improvements to shared ARM64 execution, scheduling, file I/O and display delivery. Profile terminal input and Chromium under load before choosing a shared bottleneck. A shared runtime could also accelerate compatible scripts that actually run under it. A replacement Node runtime would miss programs with embedded runtimes and native binaries.

For cooperating applications, explore a small versioned set of operations that any caller can use, with session-scoped data, explicit revision checks, bounded requests, deadlines and a local fallback. Select by measured total latency and expected reuse. A worker is not a security sandbox for arbitrary guest code. The experiment imports trusted code and accepts data. Never forward arbitrary scripts, host filesystem handles, auth state or environment variables. There is no production integration in this change.

## Key to compositor pixels

Four new ARM64 guests, 12 paired searches each, 96 injected Wayland keys in total. The keys select one of two implementations on a test page inside windowed Chromium. Both rank 16,000 generated rows with the same fuzzy search and update 40 list entries. The test compares every list with a reference, then changes a distinct background color in the same update. The host samples the window after commits until the expected color appears. It alternates order and reverses the initial order in alternate boots.

| Warm path | Median key to pixel | p95 | Median calculation including transport |
| --- | ---: | ---: | ---: |
| Chromium in guest | 299.5 ms | 428 ms | 198.5 ms |
| Host worker | 122.5 ms | 141 ms | 32 ms |

The median fell 59%. The guest compositor still took over 100 ms end to end on the faster path. The observation includes polling and screenshot cost. It excludes physical keyboard latency, host browser composition and display scanout. Both paths were warmed, queries serialized and the worker cache preloaded. This measures a controlled query triggered by a key, not natural typing, arbitrary sites or a cold first request.

## Running Pi session

Four separate guests ran pinned Pi 1.8.0 in RPC mode. A shell request goes over a pair of named pipes to a guest helper, then to either persistent guest Node 24.11.1 or a persistent host Node 24.24.0 worker over vsock. Both run the same [portable JS module](../tools/host-js/project-task.mjs) on 113 committed source files. Each operation has six queries per guest, paired in alternating order. No model or account is required. The module counts lexical identifier-like strings, including those in comments and strings. It is not a parser.

| Pi request | Guest median | Host median | Host wins | Median six-query total, guest / host |
| --- | ---: | ---: | ---: | ---: |
| Literal file and line search | 62.5 ms | 58.5 ms | 15/24 | 411 / 373 ms |
| Count matching tokens from scratch | 123 ms | 50 ms | 24/24 | 819 / 334.5 ms |
| Reuse sorted token counts | 50.5 ms | 43 ms | 17/24 | 568.5 / 283 ms |

RPC duration includes the shell and result transfer. It excludes boot, helper launch and corpus loading. First indexed query includes the index build. Subsequent queries had medians of 49.5 and 43 ms. Local indexing already removes much of the repeated work. Do not equate faster JS with faster whole-agent inference. The guest Node command was an offline installer stub, so the lab mounts a separately verified binary. A preliminary jitless run was excluded. The four recorded trials used default Node flags. The final trial overlapped a test suite. Use these as directional results.

## State and limits

All 72 Pi result pairs matched. The indexed task also matched the unindexed result. The RPC session ID was checked after every pair and a dummy workspace file survived each sequence. Chromium checked a synthetic cookie, localStorage and sessionStorage after each update. Unit tests cover separate projects, cache invalidation, stale revisions and unknown operations. No live credentials or existing browser profiles were used. This does not verify OAuth, token refresh or persistence across a real login.

Offline terminal smoke checks found the provider prompt in Yoyo, sign-in in Codex, no model in Pi and the OpenCode prompt. Claude Code exited with its offline error. Only Pi ran the accelerated work. The separate host Playwright desktop, fast shell and return suites could not run here. The matching headless browser failed macOS Mach service registration. The 148 remaining Node tests passed. No changes were made to production app startup, storage or auth.

## Reproduce

From the repository root use Node 24 with JSPI, project dependencies, arch-next.erofs and the pinned fixture commit. The guest VM has four vCPUs and 2 GiB for Chromium or 1.5 GiB for Pi. The host was an Apple M2. The benchmark commands print JSON lines. The summary reads the checked-in samples and uses nearest-rank p95.

```sh
lab=$(mktemp -d)
bash tools/prepare-agents.sh "$lab/pack"
curl -fsSL https://registry.npmjs.org/node-linux-arm64/-/node-linux-arm64-24.11.1.tgz -o "$lab/node.tgz"
tar -xOf "$lab/node.tgz" package/bin/node > "$lab/node-arm"
# The Pi driver checks both binary hashes before mounting either one.
for order in forward --reverse forward --reverse; do
  node --experimental-wasm-jspi tools/host-js/keys.mjs "$order"
  node --experimental-wasm-jspi tools/host-js/pi.mjs "$lab/pack" "$lab/node-arm" "$order"
done
node --experimental-wasm-jspi tools/bench-agents.mjs "$lab/pack" --pty
node --test tools/host-js/*.test.mjs test/agents.test.mjs
node tools/host-js/summary.mjs
```
