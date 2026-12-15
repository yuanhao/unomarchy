# Performance candidate test guide

[GPU, HTTPS and guest JS results](performance-followup.md) · [Earlier results](performance-results.md) · [Local comparison launcher](http://127.0.0.1:19186/try)

With dependencies installed and the matching image and packs present, run `IMAGE=arch-next.erofs PORT=19186 node serve.mjs` from the repository root. Start with the archive demo and the offline Chromium test. Use one session at a time.

This branch starts at main revision 5e2e44e. It selects changes from the [research branch](https://github.com/yuanhao/unomarchy/tree/14d5f935c10f4a7ea416c57f3bffabde691837f8) for testing before a merge. The default changes affect the page-drawn desktop. Linux Chromium keeps its normal scrolling behavior unless explicitly requested.

## Test the candidate

Use a fresh local origin and the same image, viewport, CPU count and GPU settings as the control. Use disposable sessions for comparisons. Files created with `keep=0` disappear on close.

| Test | What to check |
| --- | --- |
| Open `/desktop?keep=0` | Open Foot and Chromium. Switch workspaces, toggle fullscreen, close the focused app and confirm the dock, workspace buttons and keyboard focus follow. |
| Resize a tiled pair and a floating window | Drag slowly and quickly, release before the next frame and check that the final dimensions stick. Compare with `/desktop?keep=0&resize=immediate` to disable pacing. |
| Use the menu, app grid, emoji picker and clipboard history | Navigate, search, paste, delete a clipboard entry and check that the preview and selected action agree. Check the clock across formats. |
| Open `/desktop?keep=0&scroll=instant` | Compare the same long page in Linux Chromium. Wheel steps should stop sooner and feel more abrupt. In Options, changing storage back to persistent should clear this setting. |
| Compare 03 and 05 on `/try` | Type lake, clear the field and repeat. Both run the same offline page. Only 05 requests earlier V8 compilation with `keep=0&js=early`. |

Run the focused checks from the repository root with Node 24.

```sh
node --test test/tiler.test.mjs test/resize-flow.test.mjs test/scroll-option.test.mjs test/relay.test.mjs
```

## Scope

The candidate reuses unchanged shell controls and clock data, reduces redundant layout work, preserves the last drag movement and paces resize requests independently for each Wayland window. The optional Chromium switch applies only to explicitly disposable sessions and respects an existing scrolling preference.

The candidate now also reads fonts and wallpaper as bytes. Use `assets=legacy` for the Base64 transport. Explicit disposable sessions can enable the in-memory commit badge with `perf=1` or the separate streaming compression command with `boost=1`. The latter uses browser streams with the existing guest command interface. The input-aware launch delay (`pace=input`) remains experimental and is off in all five launcher links. The relay notification describes connection state only.

ARM64 kernel and emulator JIT trials, WASI services, agent mounts in the desktop, snapshots, host web tiles, replacement browsers, graphics scaling, CPU presets, service-worker changes and changes to relay access remain outside the candidate. The [research report](https://github.com/yuanhao/unomarchy/blob/14d5f935c10f4a7ea416c57f3bffabde691837f8/docs/interaction-performance.md) describes the measurement methods and earlier results.

## Candidate verification

On Apple M2 with Node 24.24.0 and arch-next.erofs, the research harness was run against these candidate modules. Two fresh offline guests ran Linux Chromium under the headless Wayland compositor with software rendering, reversing the starting order. After dropping the first pair in each guest there were eight drags per mode. All 20 trials acknowledged the final 960 × 580 size.

| Median per drag | Immediate | Paced |
| --- | ---: | ---: |
| Requests | 60 | 12 |
| Acknowledgements during motion | 2.5 | 10 |
| Release to final acknowledgement | 144.8 ms | 115.6 ms |
| Process CPU time | 3405 ms | 3261 ms |

CPU direction varied by run. The main gain was more intermediate updates during the drag. These events cannot establish visible frame rate. In guest Chromium the navigation traces agreed and repeated focus changes dropped from 400 direct child mutations to zero per 200 changes. The configuration test verified the Chromium flag and all eight scroll endpoints. Those initial 15 focused checks passed. See the [latest results](performance-results.md) for additional tests, a visible in-app browser run and the remaining release gates.
