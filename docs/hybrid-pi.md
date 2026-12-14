# Hybrid execution in a running Pi coding session

14 December 2026 · [Earlier WASI measurements](bulk-performance.md) · [Upstream review](upstream-performance.md)

## Decision

Keep GNU grep for fixed-string search. Use the opt-in WASI gzip filter for large text archives in the disposable lab. No system binary, Pi configuration, PATH entry or production setting was changed. A caller must explicitly select the filter. Search stays available for comparisons.

## Live results

Pi 1.8.0 ran in RPC mode inside four separate arch-next ARM64 Linux VMs. The benchmark sent real shell requests to Pi with no model, credentials, relay or host directory. Pi itself stayed on ARM64. Each VM generated a synthetic TypeScript file of 65,536 exports. The 64 pending records were spaced 1,024 lines apart.

| Candidate and phase | Stock ms | Candidate ms | Change in time | Candidate faster |
| --- | ---: | ---: | ---: | ---: |
| WASI search | 68.41 | 95.06 | +38.9% | 0/8 |
| WASI gzip | 546.80 | 138.68 | −74.6% | 8/8 |
| Workflow with both WASI tools | 1401.76 | 1038.25 | −25.9% | 8/8 |
| Mixed control, GNU grep on both sides | 69.15 | 70.11 | +1.4% | 3/8 |
| Mixed, WASI gzip | 488.59 | 133.08 | −72.8% | 8/8 |
| **Mixed workflow, GNU grep and WASI gzip** | **1471.48** | **976.13** | **−33.7%** | **7/8** |

Each group uses its own paired controls. The direct quantity of interest is the within-group comparison. Between-group timing can shift with system load. Values are pooled medians across eight measured pairs per group, two VMs, four rounds each. Each VM warmed both modes once. Order alternated and the second VM reversed the initial order. Rows in one VM are correlated. [Both WASI tools](hybrid-wasi.jsonl) and [mixed](hybrid-mixed.jsonl) include warm-up turn zero.

The full workflow ran two searches, edited one record with sed, compressed the file, verified it with Linux gzip and cmp, checked a one-line Git diff and restored the original tracked content. It required counts of 64 then 63. Standalone compression timing excludes validation. Workflow timing includes validation and restore. Every round checked the session identity. Times include Pi RPC and shell dispatch. The filter uses zlib and the control uses GNU gzip, both at level 6. This is a practical tool comparison. See the earlier identical-source measurements to isolate the compilation target. Results say nothing about model response latency, other agents, page loading or browser frame rate.

## Search contract

The [small search filter](../tools/wasi-search.c) reads stdin and accepts one literal, with optional -c for counts. By default it emits numbered matching lines. Status is 0 for matches, 1 for none and 2 for invalid usage or I/O errors. It has no regex, recursive traversal, filename or repository semantics. Its line buffer grows to the longest input line. The [guest comparison](../tools/check-wasi-search.mjs) matched GNU grep under LC_ALL=C on 20 checks covering output and exit status, including empty input, an empty pattern, a NUL in input, UTF-8 bytes, a final unterminated line and a match across the 128 KiB read boundary. A multi-line pattern was rejected. Per-line handling and crossing the WASI interface can cost more than an optimized GNU grep scan.

## Reproduce

Follow the [bulk lab setup](bulk-performance.md) to create the gzip build and set ZIG and d. Use the pinned Pi artifact from [agent setup](agent-performance.md) in PI_PACK. Only use trusted programs in the local lab.

```sh
"$ZIG" cc -target wasm32-wasi -static -O3 -s tools/wasi-search.c -o "$d/pack/search-wasm32-wasi"
node --experimental-wasm-jspi tools/check-wasi-search.mjs "$d/pack/search-wasm32-wasi"
for option in '' --mixed; do
  for order in '' --reverse; do
    node --experimental-wasm-jspi tools/bench-hybrid-pi.mjs "$PI_PACK" "$d/pack" $option $order
  done
done
node tools/hybrid-summary.mjs
AGENT_LAB=1 IMAGE=arch-next.erofs PORT=19177 WASI_GZIP="$d/pack/gzip-wasm32-wasi" WASI_SEARCH="$d/pack/search-wasm32-wasi" node serve.mjs
```

The summary reads committed results. Open [the local offline lab](http://127.0.0.1:19177/agent-lab), wait for readiness and try the following in a terminal.

```sh
printf 'first\nsecond\n' | /tmp/uno-search second
printf 'hello\n' | /tmp/uno-gzip | gzip -dc
```

The local HTTP endpoints and Node-hosted guest were tested. The browser desktop was not exercised end to end. Without the search build, the existing gzip lab still works. The normal desktop never loads either tool.
