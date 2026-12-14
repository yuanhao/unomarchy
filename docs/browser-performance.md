# Chromium performance on /desktop

[Runtime responsiveness, desktop redraws and live workloads](runtime-performance.md)

[Phases 4–9 and early Web startup](browser-pipeline.md) · [Browser settings](browser-options.md)

The fast desktop uses a boot pack and an optional browser delta. The full Hyprland route has its own pair. Rebuild both pairs from the same image when shipping a new release. Existing deployments with only the old browser pack keep working via HTTP 404 fallback.

## Build and verify

Use Node 24, the installed dependencies and a Playwright Chromium build with JSPI. From the repository root, for a local arch-next image, run

```sh
node tools/make-pack.mjs arch-next.erofs --fast
node --test test/browser-performance.test.mjs test/sw-stream.test.mjs test/relay.test.mjs
PACK_PREFIX=arch-next node test/sw-stream.test.mjs
IMG=arch-next.erofs node test/fast.test.mjs
```

The fast builder disables speculative warm-up, records desktop operations, then launches Chromium and records the remaining chunks in first-use order. It writes arch-next.fast.pack and arch-next.fast.more.pack. The existing builder without --fast produces arch-next.pack and arch-next.more.pack. Publish the fast browser pack alongside the matching image. The service worker uses a distinct completion marker for this delta. An old cached full pack is still useful if a fast index is missing.

## Benchmark

```sh
for mode in cold immediate warm return idle; do
  IMG=arch-next.erofs RUNS=10 MODE=$mode node tools/bench-browser.mjs > "$mode.jsonl"
done
IMG=arch-next.erofs MODE=warm DPR=2 SCALE=85 node tools/bench-browser.mjs
IMG=arch-next.erofs MODE=cold node tools/profile-browser.mjs
IMG=arch-next.erofs SITE=https://en.wikipedia.org/wiki/Linux node tools/bench-browser.mjs
```

Each line contains one fresh context. Compare medians on the same host, image, viewport, GPU backend and build. SOFT=1 selects SwiftShader. Profile runs incur sampling overhead and should be compared only with other profile runs.

- cold disables automatic warm-up. immediate launches as soon as the local file is prepared with automatic warm-up enabled. warm waits for the guest Chromium singleton socket and process. This signal precedes a painted window.
- return performs a cached second boot in the same context. All modes use an ephemeral guest disk to isolate the HTTP and service worker caches. idle observes a desktop with no explicit browser request for 30 seconds.
- The offline fixture times numeric operations, 2,000 DOM insertions plus layout, 90 scrolling frame intervals and a keyboard response. Window time includes detection latency. Fixture time includes scrolling. Key-to-title includes the host bridge. Key-to-two-frames is a guest callback timing, not a physical display measurement.
- SITE opts into the local relay and real web traffic. Title time can include an error page or consent screen. Verify the actual page before drawing conclusions. A title alone does not measure interactivity.
- Server counters track requested bytes up to sampling time. They can count a whole stream before it finishes. GPU image counts are not presented frames. Record frame intervals in milliseconds and compare tail latency separately from the median.

## Controls and tradeoffs

The default desktop delays warm-up when memory is limited. Mobile, data saver, slow reported connections and very low memory skip speculative launch. Use ?warm=0 for on-demand operation or ?warm=1 to override the resource policy. Warm-up can fetch a large pack even if the user never opens a window. An explicit launch never waits for the whole pack.

Default rendering follows the host display. On high-DPI screens, ?render=85, ?render=70 and ?render=60 reduce requested guest pixel density with a floor of 1x. Fractional scale support depends on the guest app. Verify text quality and pointer mapping on your hardware. No frame dropping is enabled.

Theme changes normally arrive through shell notifications. A visible-tab check every 30 seconds catches changes made directly on disk. A hidden tab rechecks on becoming visible. Wallpaper bytes are read directly, and repeated icon or palette refreshes are serialized.

## Local Chrome checks on December 13, 2026

A separate local test page ran the offline fixture on the same Apple M2 host, using a fresh localhost origin per build, arch-next, ephemeral disk, network disabled, warm=1 and default scale. Playwright launch was blocked by the local macOS sandbox, so the existing Chrome session ran a diagnostic page with a visible 100 ms polling panel. It requested the browser at the first warm marker or 65 seconds after navigation, whichever came first. All three reached that cutoff before the marker. Times below include writing the tiny local file. They are **not** fully warmed launch times.

| Build | Desktop ready | Request to window | Extra range requests | Range MiB | Browser pack MiB |
|---|---:|---:|---:|---:|---:|
| 5e2e44e | 31.49 s | 47.16 s | 159 | 88 | 180 |
| 03ea9e3 with the existing pack | 35.11 s | 43.79 s | 188 | 97.75 | 180 |
| b961839 with experimental pack | 31.43 s | 49.06 s | 39 | 13.5 | 275 |

Each row is a single run. The original guest window was still loading when the test stopped about 116 seconds after launch. The other two completed. The experimental pack combined observed misses from the preceding run with the legacy browser index, excluding boot chunks. It was constructed to check coverage and did not come from a fresh --fast trace. It is not shipped. Its lower request count came with more requested bytes overall, and it did not demonstrate faster startup. A fresh --fast rebuild and matched repeated runs on the target network are required before promotion.

The first branch run measured 14.3 s for the DOM fixture, a median guest frame interval of 50 ms and a 379 ms key-to-two-frame delay. The experimental run measured 14.7 s, 64.2 ms and 319 ms. These are poor interaction timings. The baseline did not finish, so no change in rendering performance can be attributed to this branch. At 85% scale a separate smoke check confirmed wallpaper, terminal, Chromium and tiling appeared. Keep full resolution as default. The results warrant profiling the guest workload separately from pack transfer.

## Launcher scheduling experiment and guest profiling · 13 December 2026

On the feature branch only, use `/desktop?deferLauncher=1` or set
`DEFER_LAUNCHER=1` in tools/bench-browser.mjs. Omit the option to restore
normal scheduling. It changes no stored settings. App discovery starts as
usual. Package versions and a repeat icon scan can wait up to a 30-second
timer after discovery. A grid open releases both jobs immediately. A first
scan or a new icon name bypasses the icon delay. Cached pictures may be
stale and version labels may appear later. A theme change can still trigger
its own scan. No services are killed or reniced by this option.

### Offline controls

Run from the repo root, with the local image and Node 24 supporting JSPI.

```sh
node --experimental-wasm-jspi tools/bench-launcher.mjs arch-next.erofs
node --experimental-wasm-jspi tools/profile-guest.mjs arch-next.erofs
node --test test/browser-performance.test.mjs test/relay.test.mjs test/sw-stream.test.mjs
```

Apple M2, Node 24.7.0, four guest CPUs, 2048 MiB, fresh in-memory guest
per trial. Each pair switches order from the previous pair. Both jobs ran
concurrently with headless Chromium in the control. The experimental arm
models a cached launcher and opening the grid just after Chromium exits.
The workload includes process startup, local HTML, 200,000 square roots,
2,000 text rows, forced layout, DOM dump and process exit. No GUI, relay,
scrolling or user input. This isolates contention and cannot establish a
windowed speedup.

| Pair | Control ms | Deferred ms | Control with jobs ms | Deferred with jobs ms |
|---|---:|---:|---:|---:|
| 1 | 11025 | 10414 | 11026 | 11566 |
| 2 | 11019 | 10624 | 11020 | 12047 |
| 3 | 11139 | 10503 | 11140 | 11922 |
| 4 | 9871 | 10303 | 9872 | 11736 |
| 5 | 10648 | 10084 | 10649 | 11467 |
| Median | 11019 | 10414 | 11020 | 11736 |

Four pairs favored deferral for the browser command. All ten returned
identical version and icon digests, checksum and document height. Median
guest JS rose from 213 to 246 ms and layout from 1408 to 1484 ms. Five
pairs do not support a reliable tail estimate. Keep this option off by
default. Full desktop Chrome smoke runs on localhost (warmup, persistent
disk and service worker off) covered default cold, opt-in cached and opt-in
cold. All listed 30 apps, preserved the chro search with Chromium first,
displayed its icon, returned 12 version entries and opened menu and foot.
With deferral the version command count went from zero to one on grid
open. These checks do not cover every desktop feature.

### Guest profile

The installed unkernel revision e33fa0c uses synchronous module compilation
(js/core/jit.ts) and a 1024-slot pool per CPU (src/emu/jitcore.zig).
One separate profiled boot sampled every 500,000 instructions. First and
second Chromium commands took 10.74 and 11.23 s. JIT compilation counters
fell from 775 to 316 blocks and from 578 to 279 ms summed across CPUs.
Neither run reported failed or refused compiles. Aggregate compiler time
is not wall time. These results do not justify increasing the slot limit.

The earlier desktop libc hotspot at 0x9f5f0 resolves to strcmp+0x30
in this image (verified by guest objdump). The 256 MiB bytearray copy
probe instead sampled libc near 0x9de0c. Copy and 100k getpid probes took
1.00 and 0.92 s including Python startup and loop overhead. Neither
isolates syscall latency. Version lookup took 0.95 s, with 166 libc
samples. The original strcmp caller remains unknown. The image already
has fontconfig cache files. No changes were made to Chromium flags, the
image, CPU priority, JIT, or rendering defaults.

The browser benchmark now reports which local milestone timed out and
captures window state and JIT counters without page content. The previous
Untitled stall remains unresolved. Before any rollout, compare repeated
windowed launches, capture the failing renderer state if it recurs and
test grid scroll position during delayed metadata refresh.

## Chromium standby on an unused workspace

Experimental, disabled by default. Use `/desktop?standby=1&keep=0&warm=1`
on desktop with at least 2048 MiB of guest RAM. **keep=0 is temporary.**
Files created during the test disappear on reload. Existing persistent
disks are not used. Omit standby to go back to normal browser warmup.

The default warmup starts a windowless Chromium process. Standby starts
an ordinary Chromium window and places a recognized blank new tab on
unused workspace 9. The first plain browser launch can switch there.
Workspace 9 remains accessible in the bar. Visiting it relinquishes the
shortcut. A URL, private launch, extra argument or changed window takes
the normal path. An early request lets the pending window open on the
current workspace, with one normal launch retry if no window arrives.
The first launch uses the default browser checked at warmup time. Changing
defaults during preparation, unrecognized new-tab titles and overlapping
terminal launches remain edge cases. Window identification uses title and
app ID, not process identity. Starting a whole window earlier can compete
with other apps and costs additional memory. Keep this opt-in.

### Local comparison

[All attempts](standby-runs.csv) include a pilot with manual Enter and
four visibility changes. Those five rows are excluded from the foreground
comparison. One backgrounded standby run reached the 210 s cutoff with
no window. Its cause is unknown. All times are milliseconds from host
navigation except columns beginning with request_to, which start at
browser demand. Fresh guests shared the same localhost app metadata cache.

| Foreground medians | Windowless, n=3 | Standby, n=4 |
|---|---:|---:|
| Desktop ready | 31.97 s | 32.27 s |
| Request to observed focus | 30.60 s | 0.052 s |
| Request to two host animation callbacks after observed focus | 31.09 s | 0.088 s |
| Request to About Version title | 42.16 s | 9.40 s |
| Navigation of host desktop to guest title, including 65 s delay | 140.87 s | 106.66 s |

The three already prepared windows mounted 57–62 s after desktop readiness.
Their title times were 7.12, 8.37 and 10.43 s. The remaining foreground
standby attempt arrived early and took 43.75 s. Focus is sampled every
25 ms. Animation callbacks cannot verify guest pixels. The internal page
title tests input and navigation, not completed paint or external website
performance. Host load varied and these samples are too small for tail
estimates. No evidence of faster steady-state browsing.

### Repeating the test

Use a disposable local copy with the arch-next image, add-ons and installed
dependencies. Copy tools/standby-probe.mjs to site/fast-probe.mjs, allow
fast-probe.mjs in the copy's serve.mjs PUBLIC regex, and append a module
script loading /fast-probe.mjs to the copy's site/fast.html. Run
`IMAGE=arch-next.erofs node serve.mjs`. With a fresh localhost origin,
alternate `/desktop?keep=0&sw=0&warm=1&net=0&standby=0` and the same query
with standby=1 in Chrome. Leave the tab in front and avoid typing. The
probe calls the browser command 65 s after the desktop is ready. It waits
two host animation callbacks and 500 ms after detecting focus, pastes
chrome://version in the guest, waits two seconds and sends Enter.
Record DONE or TIMEOUT from the panel. Keep visibility changes and misses
in the raw data. Never ship this development probe.

## Unomarchy Web · 14 December 2026

Use `/desktop?native=1` for the ◎ button next to the workspaces, or
`/desktop?native=open` to open a tile when the desktop is ready. The ◎ chooser opens either
Unomarchy Web or the Linux browser once. Checking Save makes that option
the Browser shortcut default on this device and keeps ◎ available on
future visits. Linux is the initial default. Use the same checkbox to
switch back. The preference is independent of guest persistence. Use
`?native=0` to skip the integration for one visit. App links and private
windows stay in Linux. A saved Web preference skips automatic Chromium
warmup unless explicitly requested.

Tabs keep separate drafts and histories of submitted addresses in memory.
Changing tabs keeps loaded pages alive. Closing a tab discards its state.
The shell saves only the browser choice when requested.

Chrome checks verified that the options page generates the chooser URL,
the Omarchy homepage loads with guest networking disabled, switching tabs
preserves a draft, and Option+Shift+Return opens Web after a fresh boot
without a native parameter.

For local testing, run `IMAGE=arch-next.erofs node serve.mjs`
with the built image and dependencies available.

### What changes

The host loads a user-entered address in a sandboxed credentialless frame.
It uses the host network, including when Linux is offline. No guest
proxy or site header rewriting is involved. The shell shares tiling,
fullscreen, workspaces and close controls with Wayland windows. The
lock and saver make the tile inert and take focus out of the frame.

The address is the requested URL. Browsers do not reveal subsequent
cross-origin locations or reliably report refused frames. The new-tab
and Chromium controls use the entered address. New tab uses the normal
host browser session. Chromium passes the address to the guest and needs
guest networking for external sites. Avoid sensitive URLs. A site may
disallow framing, rely on storage, require forms or logins, or otherwise
render incompletely. Use a normal tab for sign-ins. On hosts without
credentialless iframe support, only the fallback controls are offered.
Inside a frame, keyboard shortcuts and activity may not reach the shell,
so the idle timer may still trigger. Click the toolbar to return keyboard
control. Guest canvas screenshots omit host-rendered content.

### Local comparison

[Ten measured loads](native-rendering.csv) on the same Mac in host Chrome.
Each path used one disposable full desktop, 2 GiB, default scale, warmup,
service worker and guest networking off. Five preview loads followed by
five guest loads. The guest ran the local file from tools/browser-workload.mjs
in Chromium, then reloaded four times. The preview used the same fixture
via loopback HTTP on a separate port, with an added results panel after
scrolling. Load the preview fixture with `node tools/native-fixture.mjs`
and enter `http://127.0.0.1:19042/` on a local development desktop. Press
a key inside the frame after READY. The /blocked route denies embedding.

| Median of five loads | Linux Chromium | Host preview |
|---|---:|---:|
| 200,000 square roots | 516 ms | 17 ms |
| Insert 2,000 rows and force layout | 3,325 ms | 44 ms |
| Median frame interval | 32.9 ms | 16.7 ms |
| 95th percentile frame interval | 179.5 ms | 17.5 ms |
| Key handler to two animation callbacks | 247 ms | 26 ms |

All ten loads returned checksum 59628255 and 90 intervals. Frame metrics
are medians of per-load statistics. Keyboard timing excludes delivery
before the event and physical display latency. Page timers belong to
different runtimes. The engines, viewport, font metrics and cache behavior
can differ. This is a local rendering comparison, with no startup,
network, login or real-site speed claim.

Chrome smoke checks covered the live Omarchy homepage, scrolling, a
frame-ancestors refusal and successful new-tab fallback, an empty-address
Chromium launch, side-by-side tiling, workspace switching, closing and
reopening the tile, and a lock/unlock cycle with iframe focus.

## Linux Chromium CPU sweep · 14 December 2026

The processor control in Options leaves Automatic at up to four virtual
CPUs. Six and eight are experimental manual choices. The query already
works on the desktop, for example `/desktop?cpus=6`. Return to Automatic
by dropping the parameter. No kernel changes or disk migration required.

### Repeat with Playwright

```sh
IMG=arch-next.erofs CPUS=4,2,1,6,8 RUNS=2 MODE=cold DPR=2 SW=0 node tools/bench-browser.mjs > sweep.jsonl
CPUS=6 node --experimental-wasm-jspi tools/profile-guest.mjs arch-next.erofs
```

The first command reverses order every other round and records requested
and effective CPU counts. Each multi-count failure emits a failed row and
sets a nonzero exit status while allowing the remaining runs to proceed.
Inspect stderr for milestones. Exclude backgrounded runs from comparisons.
Omit SW=0 for normal pack caching. The second command runs a separate
headless profile with instrumentation. Keep it separate from timing runs.

### Foreground Chrome measurements

The local macOS environment blocked automated Playwright browser launch.
These measurements used an isolated development copy in existing Chrome
on Apple M2, 1391 × 1113 at DPR 2, arch-next, disposable 2 GiB Linux guest.
Network, service worker, standby, speculative warmup, idle timer and
Unomarchy Web were disabled. This represents a cold guest on local storage.
Host caches were shared. An in-page test driver read Linux CPU IDs from
`/sys/devices/system/cpu/online`, wrote the standard browser-workload fixture
and launched Chromium after desktop readiness. It polled every 40 ms,
with a 120 s limit for the window and another 90 s for the ready title.
A synthetic A key went through the desktop keyboard bridge. The fixture
includes 200,000 square roots, 2,000 rows, layout and 90 scroll intervals.
No real sites or network timings are included.

[All eight attempts](cpu-sweep.csv) ran in the foreground. All requested
counts came online. One CPU took 59.09 s to boot and hit the window timeout.
Two CPUs took 33.63 s to boot and 124.98 s from launch to fixture completion.
Each remaining count ran twice in opposite order. The table shows arithmetic
means, including means of the individual frame percentiles. All seven
completions returned checksum 59628255, height 37053 and 90 intervals.

| vCPUs | Boot s | Window s | Fixture s | JS ms | Layout ms | Frame median / p95 ms | Key ms | Host busy | Guest available MiB |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 4 | 29.78 | 54.60 | 72.27 | 930 | 12752 | 58.5 / 300.9 | 335 | 59.7% | 1431 |
| 6 | 36.92 | 49.11 | 60.46 | 794 | 10628 | 33.0 / 252.1 | 318 | 57.9% | 1374 |
| 8 | 37.17 | 51.65 | 62.60 | 612 | 9470 | 33.5 / 221.7 | 326 | 59.0% | 1340 |

Window and fixture times both start at the launch request and overlap.
Key measures guest key handler to two animation callbacks. The CSV also
includes host dispatch to title observation. Neither measures physical
display latency. Frame intervals come from guest animation callbacks.
Host busy is the non-idle fraction of macOS CPU ticks during the attempt.
Peak active + wired + compressed physical pages were sampled every two
seconds using vm_stat. Both include unrelated processes. The Playwright
runner reports endpoint host free memory instead of peak page counts.

Six CPUs reduced mean launch-to-fixture time by 16.3% versus four but
added 7.1 s to boot. In reverse order the lead shrank to 4.3 s, less than
the 10.1 s boot penalty in that pair. Eight recorded the fastest mean
layout but key times swung from 223 to 428 ms. Keep Automatic unchanged.
Try six for longer sessions on similar hardware. More runs on additional
hosts with normal caching and warmup are needed before changing policy.
Next profile Chromium renderer activity and CPU scheduling during the
slow frames. This sample cannot attribute stalls to JIT or memory access.

## Phase 2 · Linux Chromium and ARM execution tiers

### Reproduce the scroll profile

Use the pinned unkernel e33fa0c distribution. These development routes are
disabled by default. From the repository root, start a dedicated local server.

```sh
SCROLL_PROBE=1 IMAGE=arch-next.erofs PORT=19055 node serve.mjs
```

Open this URL in a foreground Chrome tab. Use a fresh port without a
service worker. Wait for the text panel to show the final JSON lines.

```text
http://127.0.0.1:19055/scroll-test?cpus=4&keep=0&sw=0&net=0&warm=0&idle=0&native=0&profile=500000
```

The development server adds a dedicated sampler worker to the kernel
worker in memory. The stock web build lacks the time sampler used on
Node. The added worker uses unkernel's SamplerInit interrupt words and
shared counters. Requested frequency is 250 Hz per CPU. Actual cadence
can be much lower under load. A dropped sample means a full ring and
a missed tick means a previous interrupt was still pending. All samples
are statistical. Tier counts describe where the emulator noticed a
pending sample. They cannot directly measure the percentage of ARM
instructions compiled or predict the speedup from compiling more code.

For timings remove `&profile=500000` and use the same test URL on both
builds. Restart the server with `JIT_COST=base` to test the built-in
threshold against the default adaptive policy. The diagnostic page uses a separate
worker URL. The ordinary desktop retains the installed engine. Stop the
diagnostic server to remove the test routes.
It relies on three compile-cost lookups and a worker factory in the pinned
bundle. Unexpected signatures abort the experiment. No production worker,
package files, guest image or user profile are rewritten.

The workload waits for a new key after initial layout and before each
of four passes. Each pass moves by 24 CSS pixels per callback over 120
intervals. A complete down/up pair moves 2,904 pixels then returns to zero.
The wall clock includes keyboard dispatch, guest animation and title
observation. Frame intervals come from guest callbacks. They do not prove
that a particular frame was displayed. Compare foreground runs with the
same document height, scale, checksum and endpoints. Discard failed or
hidden runs from performance summaries and report them separately.

### Findings on the M2

The [time profile](scroll-profile.jsonl) is one instrumented guest with four
CPUs, 2 GiB of guest RAM and a disposable disk.
Across four scroll passes, 988 of 1,232 user samples mapped to Chromium's
executable and 142 to libc. The busiest sites were spread across many
offsets. The launch phase had 739 of 2,436 user samples in libc, including
the previously identified strcmp region. A blanket memory-copy shortcut
would miss most of the sampled scroll work.

The four virtual CPUs recorded 287, 323, 299 and 323 user samples.
This shows no clear single busy core. It does not measure scheduler waits
or rule out lock contention. The kernel recorded 144 samples and idle
recorded 463. Of 1,936 ticks, 103 were missed and zero records dropped.
That is only about 15 ticks per second per CPU across the measured
passes despite the higher requested rate. Treat these as coarse leads.
Of the user samples, 992 landed in decoded execution, 239 in compiled code
and one at a budget boundary. Compiles had no failures or refusals.

### Earlier compilation experiment

The pinned engine starts at a built-in threshold and may double it
when generating WebAssembly is expensive. The base experiment prevents
the doubling. [Unprofiled observations](jit-scroll.csv) used fresh guests
in adaptive, base, base, adaptive order with four CPUs, arch-next,
host Chrome on the M2, and the same offline desktop switches. These
measurements used isolated server copies during development. The
diagnostic routes above package the same workload for further testing.
Every pass was foregrounded and returned checksum 59628255, height
37053 and the expected scroll position. There were no failed launches.

| Mean | Adaptive | Base |
|---|---:|---:|
| Desktop ready | 33.43 s | 37.19 s |
| Chromium request to loaded title | 52.90 s | 54.81 s |
| Compiled blocks during launch | 1,870 | 3,231 |
| Compilation during launch, summed over CPUs | 2.85 s | 5.31 s |
| First scroll pass | 12.30 s | 15.17 s |
| Total for all four passes, excluding gaps | 39.59 s | 39.00 s |
| Mean of per-pass p95 frame intervals | 171.7 ms | 172.6 ms |

Two boots per setting give limited precision. Total scrolling improved
in one pair and regressed in the other. The 1.5% mean difference was
smaller than the run-to-run variation. Keep adaptive compilation.
For the next engine experiment, count how often a hot block is recompiled
after eviction or migration before investing in cross-CPU module reuse.
Compare exact module bytes and memory/table assumptions before reusing
any translation. No module cache or guest execution policy changed here.

A separate foreground check of the packaged diagnostic route completed
all four passes, reached 2904, 0, 2904 and 0, recorded no drops and
counted 686 decoded samples out of 813 user samples (84%). This was
an instrumented verification run excluded from the timing comparison.

### Follow-up on duplicate translations

The [exact module reuse study](performance-tuning.md#exact-jit-module-reuse--14-december-2026)
checked repeated bytes within and across CPU workers. See the [trace counters](jit-reuse.csv)
and the tuning log for the decision to defer caching.

## Follow-up measurements

See the [tuning log](performance-tuning.md) for the immediate-load counters,
host image and worker timing method, and the 70% vs full-resolution test.
Raw data are in [load-paths.csv](load-paths.csv) and [render-scale.csv](render-scale.csv).
The gated scroll fixture now uses absolute positions. Keep earlier relative
runs separate. Select Render scale in Options to reproduce the setting.
