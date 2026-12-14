# Desktop runtime measurements

14 December 2026 · [Tuning log](performance-tuning.md) · [Raw samples](tiler-runtime.jsonl) · [Pi workflow](hybrid-pi.md)

## Window management

Compound actions used to notify the shell immediately after arranging tiles and again after focusing. The shell can now update workspaces, the dock and sizing once with the final focus state. Set the fullscreen flag before updating dock visibility. An occupancy check can walk the tiler's own entries without querying Wayland titles. The first-window timestamp uses the workspace list already computed for the bar.

The tiler remembers the last numeric frame bounds, including for floating rectangles mutated in place. Focus still goes to the input backend on repeated requests, while only the two affected frames change their active class. Position messages still reach Wayland. Floating hit testing also avoids creating three arrays on every pointer movement. On quick release the tiler applies the last queued movement before layout and cancels the pending animation frame. A cancellation discards queued movement.

## Experiment

Run from the repository with history through da17cf19eb3056a1c13e62e8f997d181123db450, dependencies installed and arch-next.erofs available.

```sh
node --test test/tiler.test.mjs
node --experimental-wasm-jspi tools/bench-live-chromium.mjs 20 tiler
```

The [fixture](../tools/tiler-workload.mjs) loads both tilers into a real DOM in headless Linux Chromium in an offline 4-vCPU, 1 GiB guest. Version 0 comes from the commit above and version 1 from the working tree. Each trial mounts eight tiles on two workspaces. After warm-up, alternate order in pairs. Each sample times 20 cycles of focus, resize, switch away, return and layout. The shell callback models dock queries. Wayland calls are recorded with test doubles. A separate untimed trace compares occupied workspaces, frame classes, coordinates, visibility, sizes and focus events including repeated focus, floating, fullscreen, move, close and empty workspaces. A mismatch fails the run.

| Per 100 actions | Previous | Updated |
| --- | ---: | ---: |
| Shell callbacks | 140 | 100 |
| Live window list reads | 280 | 100 |
| Run 1 median, ms | 848.1 | 877.1 |
| Run 2 median, ms | 418.65 | 418.65 |
| Run 3 median after pointer fix, ms | 481.2 | 399.15 |

Each run had four samples per version. The first two runs measured the shell changes before the pointer fix. The action loop does not generate pointer events. Pointer behavior has separate unit coverage. The counts are reproducible. Timing varied substantially, including a slower first run. There is no demonstrated desktop frame-rate gain. This fixture runs under emulation while the real shell runs in the host browser. To assess perceived latency, record input-to-paint and long frames during real drags in the host with a busy guest, and compare the same session shape across builds.

The [upstream review](upstream-performance.md) still showed 294f213 at the start of this pass. No fork of its JIT or disk work is included. The desktop changes apply to the page-drawn shell. The WASI filters remain separate opt-in experiments.
