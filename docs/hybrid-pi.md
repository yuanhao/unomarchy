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

## Adding a streaming decoder

The updated [filter](../tools/wasi-gzip.c) compresses stdin by default. With -d it inflates gzip members in sequence, checking each trailer. It rejects trailing garbage and unsupported flags. It can write partial output before an error, so check the pipeline status and use a temporary output file before replacing data. Earlier builds ignore arguments. Rebuild before using -d.

Two independent comparisons each used two fresh guests, opposite starting orders, one discarded warm-up pair per guest and eight measured pairs in total. The same Pi session stayed alive within each guest. The standalone decode measurement includes the pipe to cmp. Each standalone archive was also verified with GNU gzip outside its timer. The new workflow comparison uses stdin redirection for both decoders.

| Comparison and operation | Control median ms | Candidate median ms | Time saved | Wins |
| --- | ---: | ---: | ---: | ---: |
| Stock vs both filters, compress | 457.76 | 118.56 | 74.1% | 8/8 |
| Stock vs both filters, decode and compare | 186.97 | 118.96 | 36.4% | 8/8 |
| Stock vs both filters, whole workflow | 1249.61 | 822.03 | 34.2% | 8/8 |
| Same WASI encoder, change decoder only, decode and compare | 171.37 | 111.85 | 34.7% | 8/8 |
| Same WASI encoder, change decoder only, whole workflow | 859.72 | 752.17 | 12.5% | 7/8 |

[Stock comparison](hybrid-dual.jsonl) and [decoder isolation](hybrid-decode.jsonl) include warm-ups. Both sides use GNU grep. Its median rose from 73.46 to 79.75 ms in the stock comparison despite identical commands. Treat small changes as noise. Use the second comparison to estimate decoder value because compressed bytes can differ between encoders. Do not add percentages across experiments.

The guest regression checks cover random input lengths 0, 1, 131071, 131072, 131073 and 4194304, both directions against GNU gzip, concatenated streams, empty encoded input, wrong magic, truncation, incomplete second member, bad CRC and unsupported options. No automatic substitution is enabled. These results apply to the benchmark's archive-heavy shell work.

## Search contract

The [small search filter](../tools/wasi-search.c) reads stdin and accepts one literal, with optional -c for counts. By default it emits numbered matching lines. Status is 0 for matches, 1 for none and 2 for invalid usage or I/O errors. It has no regex, recursive traversal, filename or repository semantics. Its line buffer grows to the longest input line. The [guest comparison](../tools/check-wasi-search.mjs) matched GNU grep under LC_ALL=C on 20 checks covering output and exit status, including empty input, an empty pattern, a NUL in input, UTF-8 bytes, a final unterminated line and a match across the 128 KiB read boundary. A multi-line pattern was rejected. Per-line handling and crossing the WASI interface can cost more than an optimized GNU grep scan.

## Reproduce

Follow the [bulk lab setup](bulk-performance.md) to create the gzip build and set ZIG and d. Use the pinned Pi artifact from [agent setup](agent-performance.md) in PI_PACK. Only use trusted programs in the local lab.

```sh
"$ZIG" cc -target wasm32-wasi -static -O3 -s tools/wasi-search.c -o "$d/pack/search-wasm32-wasi"
node --experimental-wasm-jspi tools/check-wasi-search.mjs "$d/pack/search-wasm32-wasi"
node --experimental-wasm-jspi tools/check-wasi-gzip.mjs "$d/pack/gzip-wasm32-wasi"
for option in '' --mixed --dual --against-mixed; do
  for order in '' --reverse; do
    node --experimental-wasm-jspi tools/bench-hybrid-pi.mjs "$PI_PACK" "$d/pack" $option $order
  done
done
node tools/hybrid-summary.mjs
AGENT_LAB=1 IMAGE=arch-next.erofs PORT=19178 WASI_GZIP="$d/pack/gzip-wasm32-wasi" WASI_SEARCH="$d/pack/search-wasm32-wasi" node serve.mjs
```

The summary reads committed results. Open [the local offline lab](http://127.0.0.1:19178/agent-lab), wait for readiness and try the following in a terminal.

```sh
printf 'first\nsecond\n' | /tmp/uno-search second
printf 'hello\n' | /tmp/uno-gzip | /tmp/uno-gzip -d
```

The local HTTP endpoints and Node-hosted guest were tested. The browser desktop was not exercised end to end. Without the search build, the existing gzip lab still works. The normal desktop never loads either tool.
