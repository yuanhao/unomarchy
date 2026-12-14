# Runtime responsiveness in the page-drawn desktop

14 December 2026 · [Tuning history](performance-tuning.md) · [Engine comparison](engine-comparison.md) · [Options](browser-options.md)

## Decisions

Enable per-window pacing during pointer resizes and reuse existing interface elements during navigation. Keep smooth scrolling as the Chromium default. Offer instant scrolling under Options for disposable sessions. Keep the current engine. These tests cover ongoing interactions with running applications and require no network relay, accounts or snapshots.

## Resize while Chromium is busy

The tiler used to send a new Wayland size on every drag frame. A slow application could spend most of the drag processing obsolete requests. The page now draws the window frame on each animation frame, sends the first size immediately, and keeps the latest size while the application is catching up. Wland reports a configure serial and an acknowledgement when the app commits a response. An acknowledgement for that serial or a newer one frees the next request. The 120 ms fallback keeps motion progressing if the app stops answering. It can allow overlapping requests on slow clients. Release sends the last queued size immediately. Windows have independent queues. Removal and VM exit cancel timers. Keyboard resizes, fullscreen and ordinary layout changes retain immediate delivery. Use `resize=immediate` to compare with the old behavior.

[Raw data](wayland-resize.jsonl) cover two guests per app, reversed starting orders, one discarded warm-up pair and four measured pairs per guest. Each drag simulates 60 sizes in about 983 ms from 720 × 460 to 960 × 580. Every trial waited for the actual guest to acknowledge the final size. The [runner](../tools/bench-wayland.mjs) uses real Linux applications, the guest wland relay and the Node wland headless compositor at scale 1. It calls the same pacing function used in the tiler. DOM drag routing is tested separately. The test machine was an Apple M2, Node 24.24.0, four vCPUs, 1536 MiB RAM, arch-next.erofs and software Chromium rendering. The first Chromium guest started as an earlier exploratory test was winding down. Its warm-up was discarded.

| Median across eight trials per mode | Chromium previous | Chromium paced | Foot previous | Foot paced |
| --- | ---: | ---: | ---: | ---: |
| Size requests | 60 | 11 | 60 | 60 |
| Acknowledgements during motion | 0 | 9 | 56 | 58 |
| Release to final acknowledgement, ms | 174.43 | 139.03 | 22.34 | 20.90 |
| Process CPU through final acknowledgement, ms | 3818 | 3473 | 1382 | 1358.5 |

On the 500-item responsive grid, Chromium acknowledged at most one update during motion with immediate delivery and 8–10 with pacing. Acknowledgements describe application progress. They cannot establish the number of frames a person saw. Foot already kept up and received all 60 requests in both modes. Initial exploratory Chromium data were discarded after a wheel check revealed that the script ran before the document body existed. The final fixture waits for a verified content height before identifying itself as ready.

## Scrolling

Choose **This visit only** in Options, then **Skip scroll animations in Linux Chromium**. The equivalent path is `/desktop?keep=0&scroll=instant`. The setting adds Chromium's --disable-smooth-scrolling flag only in an explicitly disposable guest. It respects an existing explicit preference. Wheel motion becomes more abrupt. Leave it off if you prefer animation. No changes apply to host web views or stored sessions.

[Wheel samples](wayland-wheel.jsonl) include eight fresh guests. Each page ran in default, instant, instant, default order. Each run sent eight bursts of 12 Wayland wheel steps 40 ms apart, alternating down and up. Exclude the first down/up pair in each run. All 64 endpoints matched 1440 and 0 CSS pixels. The busy fixture also changes 100 element colors on every scroll event. A separate run used the actual guest configuration fragment and verified the switch in Chromium's process arguments and all eight endpoints.

| Median across 12 measured bursts per mode | Plain default | Plain instant | Busy default | Busy instant |
| --- | ---: | ---: | ---: | ---: |
| First window commit, ms | 32 | 28.5 | 33 | 31 |
| Last wheel event to quiet signal, ms | 523.5 | 388.5 | 584.5 | 442.5 |
| CPU in 1.5 s sample, ms | 1207 | 839.5 | 2234.5 | 1631.5 |

The quiet signal includes the fixture's 150 ms debounce and the time for the updated window title to reach the compositor. Skipping animations saved 135–142 ms on this measure. CPU time fell by 30.4% on the plain grid and 27.0% on the busy one. CPU is summed across worker threads and includes the headless compositor. A commit can also reflect an unrelated redraw. The small first-commit differences are inconclusive. The results do not imply faster page downloads or a general JavaScript speedup.

## Navigation and clock

The app grid and menu now change only the old and new selected elements. Menu indices exclude section dividers. Clipboard and emoji navigation keep their existing results, change the selection, and update the preview where needed. Queries and deletion still rebuild. The clock now evaluates just the requested tokens and caches locale names and ISO week for one calendar day.

[Navigation samples](navigation-trials.jsonl) compare commit 47df4dd with the updated functions in the same guest Chromium DOM, two fresh guests and eight timed samples per version. Test doubles provide menu and application data with simplified CSS. The untimed check compares selections, a filtered app and its version, link visibility, clipboard deletion, paste, pointer selection, keyboard navigation and picked value. The grid and clipboard previously replaced their direct children on every step, 24 times per batch. Both now record zero such replacements.

| Synchronous batch in guest Chromium | Previous median ms | Updated median ms |
| --- | ---: | ---: |
| 24 steps in 400-item grid | 3272.45 | 14.30 |
| 24 steps in 100-entry clipboard | 1632.55 | 81.00 |
| 80 steps across 400 apps | 1233.75 | 735.05 |
| 80 steps through 400 menu rows | 394.55 | 37.85 |

These are isolated batches executed under emulation. The desktop normally runs in the host, so the 229× reduction for grid navigation cannot be generalized to desktop speed. [Clock checks](clock-trials.jsonl) compare 300 strings in five formats across New Year. All matched. Four warm batches took 141–157 ms before and 0.43–0.63 ms after. Only a small fraction of that work occurs on a normal clock tick.

## Reproduction

Use the repository dependencies, the same image and history including 47df4dd. Run the tests sequentially. The committed summary checks full trial sets, matching endpoints and selection traces. Raw wheel rows include a run number from 1 to 4 in execution order within each scene.

```bash
run_guest() { node --experimental-wasm-jspi "$@"; }
for app in chromium foot; do
  run_guest tools/bench-wayland.mjs "$app"
  run_guest tools/bench-wayland.mjs "$app" --reverse
done
for scene in --plain --busy; do
  for setting in --default --instant --instant --default; do
    run_guest tools/bench-wayland.mjs chromium --wheel "$scene" "$setting"
  done
done
run_guest tools/bench-wayland.mjs chromium --wheel --configured
for run in 1 2; do run_guest tools/bench-live-chromium.mjs 20 navigation; done
node tools/bench-clock.mjs
node tools/interaction-summary.mjs
```

The automated coverage excludes visible host-browser input-to-paint timing, hardware GPU compositing, live sites, relay traffic and model inference. A release evaluation should compare the same drag and wheel gestures on a GPU-backed display with a busy guest and verify the last size after a quick release.
