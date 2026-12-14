#!/usr/bin/env bash
# Use a fresh output directory and trusted local packages only.
set -euo pipefail
out=${1:?output directory}
mkdir "$out"
node -v >"$out/node.txt"
run() {
  local mode=$1 job=$2 round=$3
  shift 3
  export UNO_ENGINE="$mode" UNO_TRIAL_DIR="$SDK_DIR"
  if [[ $mode == binaryen ]]; then export UNO_TRIAL_DIR="$OPT_DIR"; fi
  local base="$out/$round-$mode-$job"
  echo "round $round $mode $job"
  node --experimental-wasm-jspi "tools/bench-$job.mjs" "$@" >"$base.jsonl" 2>"$base.log" || {
    tail -c 500 "$base.log" >&2
    return 1
  }
}
round=0
for order in 'pinned released binaryen' 'released binaryen pinned' 'binaryen pinned released'; do
  round=$((round+1))
  for mode in $order; do run "$mode" runtime "$round" 20; done
  for mode in $order; do run "$mode" live-chromium "$round" 20; done
  for mode in $order; do run "$mode" live-pi "$round" "$PI_PACK" 20; done
done
