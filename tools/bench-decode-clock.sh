#!/usr/bin/env bash
# Four fresh guests per workload, reversing keyboard order halfway.
set -euo pipefail
out=${1:?new directory}
pack=${2:?agent pack}
mkdir -m 700 "$out"
unset UNO_ENGINE UNO_TRIAL_DIR UNO_LAB_TIERS UNO_CENSUS KW_JIT_CHAIN KW_JIT_COST KW_JIT_TAIL KW_JIT_V2
export UNO_LAB_AFFINITY=all
for slot in 1 2 3 4; do
  case "$slot" in
    1|4) export UNO_LAB_HEAT=clock ;;
    *) export UNO_LAB_HEAT=sparseclock ;;
  esac
  for app in pi keys; do
    if [[ $app = keys ]]; then
      set -- tools/host-js/keys.mjs
      if ((slot>2)); then set -- "$@" --reverse; fi
    else
      set -- tools/bench-live-pi.mjs "$pack"
    fi
    node --experimental-wasm-jspi --import ./tools/pair-worker.mjs "$@" >> "$out/$app.jsonl"
    echo "$slot $app complete" >&2
  done
done
