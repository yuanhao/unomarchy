# Browser performance, phases 4–9

14 December 2026 · Starting revision `f7496b7` · [Settings](browser-options.md) · [Earlier experiments](performance-tuning.md)

**Use early Web when a compatible website is the first thing you need.**
The address field became available about 6.66 seconds sooner on the
matched local test. Linux still took about 6.5 seconds to start.
Keep the existing Linux defaults. None of the tested guest changes
demonstrated a repeatable advantage over the normal variation.

## Phase 8 · Web before Linux

Previously `native=open` waited for desktop readiness before loading the
host UI. The new `native=early` creates the normal tiler first, loads Web
alongside a disposable boot and attaches Wayland to the same tiler later.
The frame stays in the same DOM subtree. Moving it to another container
could reload a page and lose its state. A resize observer follows the
desktop from the first host mount. Focus on a host window can now work
before Wayland connects. Linux commands and the chooser stay disabled
until the desktop is ready. Closing Web reveals the boot screen.

Stored machines can reload during image migration. They wait for that
check before showing Web. The disposable timings below do not apply to
persistent startup. Browser choice, embedding policy, Linux defaults and
the ability to run Chromium remain unchanged.

### How much earlier?

[Measurements](web-startup.csv) from the in-app browser, in test order.
All numbers are milliseconds. Use the same host for both modes.

| Mode | Focused address | Local frame load event | Linux ready |
|---|---:|---:|---:|
| Open after Linux | 6888 | 6996 | 6831 |
| Early | 72 | 186 | 6554 |
| Early | 70 | 180 | 6556 |
| Open after Linux | 6577 | 6640 | 6509 |

The two-run medians are 6732.5 and 71 ms for a focused address field,
a 98.9% reduction in that wait. Across the two runs per mode, the
desktop medians were 6670 and 6555 ms. This sample cannot establish a
Linux startup improvement. A separate Chrome early run gave 139 ms
and 39617 ms respectively. The Chrome control session disconnected,
so exclude it from the comparison. A final check after the pre-boot
resize adjustment gave 153 ms and 6283 ms in the in-app browser.

The smoke script starts its clock as its module executes, before the
desktop module. It observes a focused, nonzero-width input at 20 ms
poll intervals. Desktop ready uses the desktop module's own start clock.
These clocks exclude initial navigation and module downloads. The frame
event can fire on blocked content. A separate check on the ordinary
desktop saw the cross-origin fixture's actual UNO_READY title and rows.
These figures do not predict remote network time, input latency under
load or compatibility with sites requiring authentication.

## Phases 4–7 · Linux Chromium

[Run data](pipeline.csv) includes all complete, visible trials. Four
virtual CPUs, 2 GiB guest RAM, local arch-next, host DPR 2, full output
scale. The Chrome viewport was 1107 × 1108, the in-app browser 1280 ×
720. Compare within each column only. Stock means the default guest
settings with the same timing instrumentation as its alternatives.

| Configuration | Chrome scroll total (s) | In-app scroll total (s) | In-app launch to loaded (s) |
|---|---:|---:|---:|
| Stock before | 21.186 | 9.107 | 11.647 |
| Canvas 2D | incomplete | 8.995 | 11.987 |
| JIT v2 | 24.929 | 9.010 | 11.122 |
| Two raster threads requested | 24.015 | 8.975 | 11.445 |
| Stock after | 34.884 | 9.004 | 11.147 |

Each run opens a fresh offline desktop, launches the same 2000-row
fixture in guest Chromium and performs four alternating scroll passes.
Every accepted pass validated 120 animation intervals, checksum 59628255
and the 2904 or zero endpoint within one CSS pixel. The totals exclude
inter-pass sleeps and snapshot collection. Guest frame callbacks do not
measure physical display refresh. In the in-app run the per-pass p95
intervals spanned 17.0–19.8 ms across variants and controls. This workload
was already close to the animation cadence limit on that viewport.

### 4 · Compositor reuse

Wland's 2D presenter already uses damage rectangles for size-matched
images. The WebGL path uploads the image as a full texture. The probe
sums rectangle areas for every GPU image and caps each sum at its buffer
size. In every complete trial that total equalled the full pixel count.
Overlapping rectangles can overstate coverage. This is a measurement of
damage reported by the producer, not a byte comparison. A buffer ID can
be reused with different contents, so skipping a frame on ID alone risks
stale pixels. No such cache was added.

Synchronous presenter calls summed to 53–79 ms across each Chrome run
and 12 ms in the smaller viewport. These totals exclude upstream image
creation and asynchronous GPU work. Canvas was 9 ms ahead of the second
in-app stock control across four passes. Keep automatic presentation.

### 5 · ARM64 translation

The lab enables the pinned unkernel KW_JIT_V2 format in the main and
both embedded CPU worker copies. The installed package stays intact.
Every accepted run reported zero JIT compilation failures. In-app v2
used 1200 ms of aggregate launch compilation versus 1150 and 1117 ms
for controls, and 165 ms during scrolling versus 109 and 96 ms.
Time across workers can overlap. A format change alone did not deliver
a 2× execution gain. This test measures one guest application, not
general ARM instruction throughput.

### 6 · Worker delays

A 25 ms worker timer records gaps of at least 100 ms. For each gap
between resolved GPU images of at least 100 ms, count workers whose
timer gap overlapped it by at least 50 ms. In Chrome, 67 of 177 long
image gaps overlapped one or more delayed workers, and two overlapped
all four. In-app the counts were 3 of 5 and zero. These timings cannot
distinguish a busy worker from descheduling. They do not justify a new
CPU policy. The two Chrome controls differed by 13.698 seconds, much
more than the differences between the intervening variants.

Two Chrome 2D attempts failed while collecting worker snapshots after
three passes. One tab became hidden and returned three of four replies.
The visible retry returned two. Both were excluded. The diagnostic
response budget increased from 200 to 1000 polls of 20 ms for pipeline
runs only. A complete 2D run then succeeded in the in-app browser.
After separating the timing channel from the instruction counters a
final stock check passed all four phases in 9188 ms with aligned clocks.

### 7 · Chromium startup and raster work

Only the raster route requests --num-raster-threads=2. Actual worker
count was not independently verified. Its 8.975 seconds in-app was
29 ms faster than the second control, less than the 103 ms between
controls. Launch to the fixture's loaded signal remained above 11 s.
The earlier [standby experiment](standby-runs.csv) can move startup
before a user request. It consumes resources and cannot improve the
speed of scripts in an active tab. Keep it optional. The next useful
guest trace would separate Chromium's main thread, raster work and
frame delivery on the same clock during one of the slow passes.

## Phase 9 · Reproduction and regression coverage

Use Node 24, the pinned dependencies and a matching local arch-next
image. Run the two commands in separate terminals.

```sh
node tools/native-fixture.mjs
PIPELINE=1 SCROLL_PROBE=1 PORT=19075 IMAGE=arch-next.erofs node serve.mjs
```

Use one tab on a fresh local origin. The test guest is disposable.
The smoke route automatically submits only the loopback fixture.

- Open `http://127.0.0.1:19075/web-smoke?keep=0&sw=0&net=0&warm=0&idle=0&native=open&cpus=4`.
  Repeat with `native=early`, then reverse order. Record the final JSON.
  The script checks focus, guest button readiness, frame policy, a second
  tab's draft, frame identity, workspace switching, opening foot, closing
  Web and focus returning to the terminal.
- Open `http://127.0.0.1:19075/pipeline-stock?keep=0&sw=0&net=0&warm=0&idle=0&native=0&cpus=4`.
  Repeat with paths `/pipeline-canvas`, `/pipeline-v2`, `/pipeline-raster`
  and `/pipeline-stock`. Save the JSON lines after completion. Exclude
  hidden or failed runs, document them and keep the viewport fixed.
- For the test suite run
  `IMG=arch-next.erofs PACK_PREFIX=arch-next node --test --test-concurrency=1 test/*.test.mjs`.
  The seven non-launch suites passed all 62 tests. The desktop, fast
  and return suites failed before browser startup because the macOS
  sandbox denied Chromium's Mach port registration. These three suites
  still need a working Playwright host before release.

Live checks also covered the Options link, a keep=1 startup with guest
controls enabled, closing Web, default startup with service worker
enabled and the terminal shortcut. Disk migration, recovery from boot
failure, real sites, phones and other browser engines remain unverified.
The changes are opt-in. Remove native=early to restore normal startup.
