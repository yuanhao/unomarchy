#!/usr/bin/env bash
# Use a fresh checkout from a local bare mirror. No edits to the source repository.
set -euo pipefail
out=${1:?new directory}
repo=${2:?unkernel mirror}
rev=294f21348e98458a950cb2638f836e27114c7e22
mkdir "$out"
git -C "$repo" archive "$rev" build.zig build.zig.zon src include test | tar -xf - -C "$out"
cd "$out"
python3 - <<'PY'
from pathlib import Path
src = Path("src/emu/harness.zig")
code = src.read_text()
needle = '        m.print("[kwemu-jx]'
assert code.count(needle) == 1
# Ax[0..17] and Gx[13..34] from this revision's kw_debug_stats layout.
code = code.replace(needle, r'''        m.print("[tier]", .{});
        for (j[194..212]) |value| m.print(" {d}", .{value});
        for (j[115..137]) |value| m.print(" {d}", .{value});
        m.print("\n", .{});
'''+needle)
src.write_text(code)
PY
zig build -j3 -Dkwemu-stats=true
# Identical 2^24 increments. Vary only the instruction footprint and loop trips.
for bits in 6 8 11 14; do
  cat > "loop$bits.S" <<ASM
.global _start
_start:
  mov x0, #0
  mov x1, #(1 << (24 - $bits))
1:
  .rept (1 << $bits)
  add x0, x0, #1
  cbnz x0, 2f
  brk #1
2:
  .endr
  subs x1, x1, #1
  b.ne 1b
  mov x2, #(1 << 24)
  cmp x0, x2
  cset x0, ne
  mov x8, #93
  svc #0
ASM
  zig cc -target aarch64-linux-musl -nostdlib -static "loop$bits.S" -o "zig-out/guest/a64/loop$bits.elf"
done
