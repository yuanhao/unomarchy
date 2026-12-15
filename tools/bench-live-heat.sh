#!/usr/bin/env bash
# A separate process and VM for every observation. No installed kernel edits.
set -euo pipefail
out=${1:?new directory}
pack=${2:?agent pack}
mkdir -m 700 "$out"
unset UNO_ENGINE UNO_TRIAL_DIR UNO_LAB_TIERS UNO_CENSUS KW_JIT_CHAIN KW_JIT_COST KW_JIT_TAIL KW_JIT_V2
export UNO_LAB_AFFINITY=all
trial(){
  local mode=$1 app=$2
  local opts=() cmd=(tools/host-js/keys.mjs)
  if [[ $mode == *count ]]; then opts=(--import ./tools/pair-worker.mjs); fi
  if [[ $app == pi ]]; then cmd=(tools/bench-live-pi.mjs "$pack"); elif [[ ${3:-} == reverse ]]; then cmd+=(--reverse); fi
  UNO_LAB_HEAT=$mode node --experimental-wasm-jspi "${opts[@]}" "${cmd[@]}" >> "$out/$app.jsonl"
  echo "$mode $app complete" >&2
}
case "${3:-charge4}" in
  charge4) candidate=charge4; probe=count ;;
  ring64) candidate=ring64; probe=ring64count ;;
  *) exit 2 ;;
esac
trial "$probe" pi
trial "$probe" keys
for mode in stock "$candidate";do trial "$mode" pi;trial "$mode" keys;done
for mode in "$candidate" stock;do trial "$mode" keys reverse;trial "$mode" pi;done
trial "$probe" keys reverse
trial "$probe" pi
