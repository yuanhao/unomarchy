#!/usr/bin/env bash
# Run from repository root with a new output directory.
set -eu
out=${1:?output directory}
mkdir "$out"
for n in 1 2 3 4; do
  args=()
  if [[ $n == 2 || $n == 3 ]]; then args=(--import ./tools/stack-worker.mjs); fi
  run_vm(){
    node --experimental-wasm-jspi "${args[@]}" "$@" 2>"$out/worker.log" || { tail -c 300 "$out/worker.log" >&2; return 1; }
    if [[ $n == 2 || $n == 3 ]]; then
      grep -q "stack rewrite active" "$out/worker.log" || { echo "No translated modules changed" >&2; return 1; }
      cat "$out/worker.log" >&2
    fi
  }
  if [[ ${APPS_ONLY:-0} != 1 ]]; then
    run_vm tools/bench-family.mjs >"$out/f$n"
    run_vm tools/bench-live-chromium.mjs 20 >"$out/c$n"
  fi
  if [[ ${SKIP_APPS:-0} == 1 ]]; then continue; fi
  order=()
  if [[ $n -gt 2 ]]; then order=(--reverse); fi
  run_vm tools/bench-apps.mjs time "${order[@]}" >"$out/a$n"
done
