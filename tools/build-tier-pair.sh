#!/usr/bin/env bash
# Build the counting harness first. Rebuild both timed variants without counters.
set -euo pipefail
out=${1:?directory created by build-tier-probe.sh}
cd "$out"
test -e zig-out/guest/a64/loop8.elf
test ! -e stock.wasm
zig build -j3 -Dkwemu-stats=false --prefix baseline
cp baseline/bin/kwemu-harness-jit.wasm stock.wasm
# Only change the promotion countdown. Instruction and interrupt accounting stay intact.
cp src/emu/jitcore.zig jitcore.original
trap 'mv jitcore.original src/emu/jitcore.zig' EXIT
python3 - <<'PY'
from pathlib import Path
src=Path('src/emu/jitcore.zig')
s=src.read_text()
needle='''            if (s > b.ninsn) {
                b.jx.st = s - b.ninsn;'''
assert s.count(needle)==1
src.write_text(s.replace(needle,'''            const charge = @max(b.ninsn, 4);
            if (s > charge) {
                b.jx.st = s - charge;'''))
PY
zig build -j3 -Dkwemu-stats=false --prefix candidate
cp candidate/bin/kwemu-harness-jit.wasm charge4.wasm
