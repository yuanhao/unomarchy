#!/usr/bin/env bash
# Run from the checkout root. Keep counter instrumentation out of timing runs.
set -euo pipefail
pack=${1:?Supply the local agent pack}
out=${2:?Supply a new output directory}
mkdir -- "$out"
unset ARM_THRESHOLD KW_JIT_CHAIN KW_JIT_COST KW_JIT_V2 KW_JIT_TAIL
run_vm() { node --experimental-wasm-jspi "$@"; }

run_vm --import ./tools/pair-worker.mjs tools/bench-agents.mjs "$pack" --first --counts \
  > "$out/arm-agent-counts.jsonl"
for variant in stock narrow narrow stock; do
  args=()
  if [[ $variant == narrow ]]; then args=(--registers); fi
  run_vm tools/bench-family.mjs --interpreter "${args[@]}" >> "$out/arm-registers-family.jsonl"
done
for order in forward reverse; do
  if [[ $order == forward ]]; then variants=(stock narrow); else variants=(narrow stock); fi
  for variant in "${variants[@]}"; do
    args=()
    if [[ $variant == narrow ]]; then args+=(--registers); fi
    if [[ $order == reverse ]]; then args+=(--reverse); fi
    run_vm tools/bench-apps.mjs time "${args[@]}" >> "$out/arm-registers-apps.jsonl"
    run_vm tools/bench-agents.mjs "$pack" --first "${args[@]}" >> "$out/arm-registers-agents.jsonl"
  done
done
node tools/arm-comparison.mjs --registers "$out"
