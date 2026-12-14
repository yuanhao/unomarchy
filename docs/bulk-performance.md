# Running selected Linux jobs as WebAssembly

[Hybrid execution in Pi](hybrid-pi.md) · [Upstream performance review](upstream-performance.md)

14 December 2026 · [Performance log](performance-tuning.md) · [ARM64 emitter trials](arm-emitter.md)

## Result

A program rebuilt for WASI can run inside the guest shell, use ordinary Linux pipes, and spend much less time executing emulated instructions. The strongest practical example here is a 4 MiB gzip filter. The stock Linux desktop remains unchanged. This is a local lab for trusted programs. It does not accelerate existing ARM64 binaries, graphical Chromium, agent model calls, or an entire desktop.

## Research and choice of approach

- [FEX library forwarding](https://wiki.fex-emu.com/index.php/Development%3ASetting_up_Library_Forwarding) and [Box64 library wrapping](https://box86.org/2024/02/how-to-create-a-wrapping/) show how selected calls can cross an emulation boundary. Their native host interfaces cannot be used directly in a browser. We tested the cost of crossing that boundary with shared guest files and browser-compatible APIs.
- [unkernel](https://github.com/pithings/unkernel) already translates hot ARM64 blocks. The pinned [WASI host](https://github.com/pithings/unkernel/blob/e33fa0cd7c874eda0f3d586eb58832b14ccea7b1/js/core/wasi-exec.ts) and [guest launcher](https://github.com/pithings/unkernel/blob/e33fa0cd7c874eda0f3d586eb58832b14ccea7b1/guest/src/kwwasi.c) provide another route. The installed arch-next image had /usr/lib/kw/kwwasi and enabled binfmt_misc registration. The host can serve a [WASI](https://wasi.dev/) program on a worker and reuse previously compiled modules while the guest handles its file descriptors. Treat this upstream feature as experimental.
- [CompressionStream](https://developer.mozilla.org/en-US/docs/Web/API/CompressionStream) provides gzip without a custom compiler. We compared this option separately with identical-source WASI and ARM64 builds using [zlib 1.4](https://zlib.net/).

## Identical-source comparison

Each row shows the median of eight measured invocations per target in two fresh VMs after one warm-up per target per workload per VM. Command order and target order alternate. Timings include vm.exec, shell launch, process execution and I/O. The check runs after timing. We used Node 24.7.0 with JSPI, Apple Silicon, arch-next.erofs, four vCPUs and 1 GiB guest RAM. No relay or persistent disk. These are Node-hosted Linux guest measurements. Browser UI and cold-start performance require separate measurements.

| Workload | ARM64 ms | WASI ms | Ratio |
| --- | ---: | ---: | ---: |
| Memory updates and copy | 52.37 | 26.14 | 2.00× |
| Recursive Fibonacci | 40.24 | 17.47 | 2.30× |
| Matrix and floating point | 404.99 | 24.71 | 16.39× |
| SHA-256 | 67.47 | 34.45 | 1.96× |
| Bytecode interpreter | 125.38 | 54.26 | 2.31× |
| gzip, 4 MiB synthetic logs | 379.69 | 78.01 | 4.87× |
| gzip, 4 MiB seeded random bytes | 928.34 | 142.79 | 6.50× |

The first five use upstream kbench.c. Checksums matched between targets. For gzip both builds use the same [filter](../tools/wasi-gzip.c) at level 6 with 128 KiB buffers. Linux gzip decoded every result and cmp checked the original. Compressed sizes matched. The WASI filter also passed guest round trips of 0, 1, 131071, 131072, 131073 and 4194304 random bytes through the lab installer. The 16× result is specific to one synthetic computation. Target compiler differences and guest overhead both affect the ratios.

## Shared buffers and cost of crossing the boundary

[The guest probe](../tools/bulk-guest.py) uses a serial PTY request for each offloaded operation. The guest waits while the host reads an agreed buffer, works and returns the result. Input and output have separate, guest-created shared files. The WebAssembly variant stages input in private memory for memory.copy or a SIMD zero-byte scan. Native scan checks shared page runs directly. The guest baseline uses libc via Python ctypes. For each profile, medians pool 12 measured samples per cell across two VMs, excluding warm-ups. Verification is outside the clock.

| 4 MiB operation | Guest ms | Host API ms | Private Wasm ms |
| --- | ---: | ---: | ---: |
| Find zero at last byte | 0.931 | 2.989 | 1.001 |
| Copy | 0.720 | 1.033 | 1.263 |
| gzip, repetitive text already shared | 102.51 | 14.89 | n/a |
| gzip, log data with staging | 277.60 | 33.24 | n/a |
| gzip, random data with staging | 723.16 | 92.42 | n/a |

The log and random cases include staging source bytes and retrieving output into guest memory. Python zlib level 6 and the host CompressionStream implementation need not use the same internal options. Small calls lose time to the handoff. At 4 KiB repetitive compression took 0.68 ms locally versus 2.48 ms offloaded. Avoid intercepting individual libc calls by default.

[The file helper](../tools/guest-gzip.mjs) stages a trusted regular guest file through shared memory and writes compressed bytes back with a separate shell call. It uses guest gzip outside 1–4 MiB or if the host compressor is unavailable. It never replaces an existing destination. This developer experiment assumes stable files and a disposable VM. Interrupted jobs can leave temporary files. File-level medians include staging and publication. On 4 MiB logs Linux gzip took 354.20 ms versus 84.38 ms through the host. On random data the medians were 975.37 and 182.46 ms. Both runs also checked small-file fallback and rejection of existing destinations.

## Try the local lab

Use only a trusted build. Starting the experimental service enables WASI execution for the disposable guest, including other compatible modules. The web service is opt-in on the local agent lab. The public deployment and default server do not load the binary. The standard gzip command remains available. The lab installs /tmp/uno-gzip only after a pipeline self-test. The original stdin-to-stdout build only encoded. Rebuild for the optional -d decoder and see the [Pi comparisons](hybrid-pi.md).

```sh
printf '%s\n' 'Hello from Omarchy' | /tmp/uno-gzip | gzip -dc
```

The next application trial should measure a recurring compute-heavy step using real project inputs, and report both its share of total work and the full command time. Suitable candidates include archive generation and indexing. Existing clients would have to select the new tool explicitly. An interactive TUI, browser renderer or network-bound model call has very different constraints.

## Reproduce

Use the repository dependencies, Zig 0.16.0 and a trusted local unkernel clone in UNKERNEL. Set ZIG to the compiler path. Use a fresh directory containing only the four intended binaries for the read-only mount. [Raw runs](bulk-runs.jsonl) contain one JSON line per repetition, including turn zero and per-call durations. Bulk ns are nanoseconds. Files and WASI ms are milliseconds.

```sh
set -eu
d=$(mktemp -d)
mkdir "$d/pack"
git -C "$UNKERNEL" show e33fa0c:test/guest/kbench.c > "$d/kbench.c"
echo "3e2a9b5b09cd8b8b0e50137bb95a40c5a988604c235345d526f547c167c4c0d2  $d/kbench.c" | shasum -a 256 -c -
for target in wasm32-wasi aarch64-linux-musl; do
  "$ZIG" cc -target "$target" -O3 -static "$d/kbench.c" -o "$d/pack/$target"
done
curl -fsSL https://zlib.net/zlib-1.4.tar.gz -o "$d/z.tar.gz"
echo "02dd159783677a749c04adbdd02b55b8a2bcc7e054f51b76b549199a916ad584  $d/z.tar.gz" | shasum -a 256 -c -
tar xf "$d/z.tar.gz" -C "$d"
bash tools/build-wasi-gzip.sh "$d/zlib-1.4" "$d/pack"
run_vm() { node --experimental-wasm-jspi "$@"; }
for trial in 1 2; do
  for p in text logs random; do run_vm tools/bench-bulk.mjs 6 "$p"; done
  run_vm tools/bench-guest-gzip.mjs
  run_vm tools/bench-wasi.mjs "$d/pack"
  run_vm tools/bench-wasi.mjs "$d/pack" --gzip
done
AGENT_LAB=1 IMAGE=arch-next.erofs WASI_GZIP="$d/pack/gzip-wasm32-wasi" PORT=19176 node serve.mjs
```

Open [the offline desktop](http://127.0.0.1:19176/agent-lab) in desktop Chrome. Wait for the lab status before using the filter. The installer and Linux pipeline were exercised in Node and the local HTTP routes verified. The interactive web session was not validated.
