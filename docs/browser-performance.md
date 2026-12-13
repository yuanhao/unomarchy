# Chromium performance on /desktop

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
