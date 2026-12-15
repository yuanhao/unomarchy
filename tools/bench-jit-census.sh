#!/usr/bin/env bash
# Run from the repository root with Node 24, a fresh output directory and pinned agent pack.
set -euo pipefail
out=${1:?new directory}
pack=${2:?agent pack}
mkdir -m 700 "$out"
unset UNO_LAB_TIERS UNO_LAB_AFFINITY UNO_ENGINE UNO_TRIAL_DIR UNO_JIT_TRACE KW_JIT_CHAIN KW_JIT_COST KW_JIT_V2 KW_JIT_TAIL
for name in keys1 pi1 pi2 keys2 keys3 pi3; do
  args=(tools/host-js/keys.mjs)
  if [[ $name == pi* ]]; then args=(tools/bench-live-pi.mjs "$pack"); fi
  if [[ $name == keys2 ]]; then args+=(--reverse); fi
  UNO_CENSUS="$out/$name.trace" node --experimental-wasm-jspi --import ./tools/jit-census-preload.mjs "${args[@]}" > "$out/$name.jsonl"
  echo "$name completed" >&2
done
node tools/jit-census.mjs "$out"
