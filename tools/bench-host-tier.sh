#!/usr/bin/env bash
# Node/V8 diagnostic only. No equivalent setting in normal web content.
set -euo pipefail
out=${1:?new directory}
pack=${2:?agent pack}
mkdir -m 700 "$out"
unset UNO_ENGINE UNO_TRIAL_DIR UNO_LAB_TIERS UNO_LAB_HEAT UNO_CENSUS KW_JIT_CHAIN KW_JIT_COST KW_JIT_TAIL KW_JIT_V2 NODE_OPTIONS
export UNO_LAB_AFFINITY=all
for slot in 1 2 3 4; do
  case "$slot" in
    1|4) budget=13000000 ;;
    *) budget=1000000 ;;
  esac
  for app in pi keys; do
    if [[ $app = keys ]]; then
      set -- tools/host-js/keys.mjs
      if ((slot>2)); then set -- "$@" --reverse; fi
    else
      set -- tools/bench-live-pi.mjs "$pack"
    fi
    node --experimental-wasm-jspi --wasm-tiering-budget="$budget" "$@" > "$out/$app-$slot.jsonl"
    node -e 'for(const s of require("fs").readFileSync(process.argv[1],"utf8").trim().split("\n"))
      console.log(JSON.stringify({budget:Number(process.argv[2]),...JSON.parse(s)}))' "$out/$app-$slot.jsonl" "$budget" >> "$out/$app.jsonl"
    echo "$slot $app complete" >&2
  done
done
