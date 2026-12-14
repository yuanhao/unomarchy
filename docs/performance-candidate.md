# Performance candidate test guide

This branch starts at main revision 5e2e44e. It selects changes from the [research branch](https://github.com/yuanhao/unomarchy/tree/14d5f935c10f4a7ea416c57f3bffabde691837f8) for testing before a merge. The default changes affect the page-drawn desktop. Linux Chromium keeps its normal scrolling behavior unless explicitly requested.

## Test the candidate

Use a fresh local origin and the same image, viewport, CPU count and GPU settings as the control. Use disposable sessions for comparisons. Files created with `keep=0` disappear on close.

| Test | What to check |
| --- | --- |
| Open `/desktop?keep=0` | Open Foot and Chromium. Switch workspaces, toggle fullscreen, close the focused app and confirm the dock, workspace buttons and keyboard focus follow. |
| Resize a tiled pair and a floating window | Drag slowly and quickly, release before the next frame and check that the final dimensions stick. Compare with `/desktop?keep=0&resize=immediate` to disable pacing. |
| Use the menu, app grid, emoji picker and clipboard history | Navigate, search, paste, delete a clipboard entry and check that the preview and selected action agree. Check the clock across formats. |
| Open `/desktop?keep=0&scroll=instant` | Compare the same long page in Linux Chromium. Wheel steps should stop sooner and feel more abrupt. In Options, changing storage back to persistent should clear this setting. |

Run the focused checks from the repository root with Node 24.

```sh
node --test test/tiler.test.mjs test/resize-flow.test.mjs test/scroll-option.test.mjs test/relay.test.mjs
```

## Scope

The candidate reuses unchanged shell controls and clock data, reduces redundant layout work, preserves the last drag movement and paces resize requests independently for each Wayland window. The optional Chromium switch applies only to explicitly disposable sessions and respects an existing scrolling preference.

Kernel and JIT trials, WASI acceleration, agent mounts, snapshots, host web tiles, browser standby, graphics scaling, CPU presets, service-worker changes and relay changes stay out. The [research report](https://github.com/yuanhao/unomarchy/blob/14d5f935c10f4a7ea416c57f3bffabde691837f8/docs/interaction-performance.md) describes the measurement methods and earlier results.

## Candidate verification

On Apple M2 with Node 24.24.0 and arch-next.erofs, the research harness was run against these candidate modules. Two fresh offline guests ran Linux Chromium under the headless Wayland compositor with software rendering, reversing the starting order. After dropping the first pair in each guest there were eight drags per mode. All 20 trials acknowledged the final 960 × 580 size.

| Median per drag | Immediate | Paced |
| --- | ---: | ---: |
| Requests | 60 | 12 |
| Acknowledgements during motion | 2.5 | 10 |
| Release to final acknowledgement | 144.8 ms | 115.6 ms |
| Process CPU time | 3405 ms | 3261 ms |

CPU direction varied by run. The main gain was more intermediate updates during the drag. These events cannot establish visible frame rate. In guest Chromium the navigation traces agreed and repeated focus changes dropped from 400 direct child mutations to zero per 200 changes. The configuration test verified the Chromium flag and all eight scroll endpoints. All 15 focused Node tests passed. Visible host rendering, hardware GPU behavior and live network browsing remain manual checks before merging.
