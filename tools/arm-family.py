"""Offline AArch64 loops. Build inside the disposable Linux guest."""
import ctypes
import json
from pathlib import Path
import subprocess
import time

ops = {
    "nop": "nop",
    "move": "mov x4, x3",
    "add": "add x4, x4, #1",
    "xor": "eor x4, x4, x3",
    "multiply": "mul x4, x4, x3",
    "load": "ldr x4, [x1]",
    "store": "str x3, [x1]",
    "loadPair": "ldp x4, x5, [x1]",
    "storePair": "stp x3, x4, [x1]",
    "branch": "cbz x3, 2f",
    "compareBranch": "cmp x3, #0\nb.eq 2f",
    "vectorAdd": "add v0.16b, v0.16b, v1.16b",
}
source = [".text"]
for name, op in ops.items():
    source.append(f"""
.p2align 6
.global run_{name}
.type run_{name}, %function
run_{name}:
    mov x3, #3
    mov x4, #1
    movi v0.16b, #0
    movi v1.16b, #1
1:
    .rept 32
    {op}
    .endr
    subs x0, x0, #1
    b.ne 1b
    {"umov w4, v0.b[0]" if name == "vectorAdd" else ""}
    mov x0, x4
    ret
2:
    mov x0, #0
    ret
""")
Path("/tmp/family.s").write_text("\n".join(source))
subprocess.run(["as", "-o", "/tmp/family.o", "/tmp/family.s"], check=True)
subprocess.run(["ld", "-shared", "-o", "/tmp/family.so", "/tmp/family.o"], check=True)
lib = ctypes.CDLL("/tmp/family.so")
word = ctypes.c_uint64
data = (word * 2)(3, 9)
loops = 250003
for trial in range(4):
    for name in (list(ops) if trial % 2 == 0 else reversed(ops)):
        f = getattr(lib, "run_" + name)
        f.argtypes = [word, ctypes.POINTER(word)]
        f.restype = word
        data[:] = [3, 9]
        f(16000, data)
        data[:] = [7, 9]
        t = time.monotonic_ns()
        value = f(loops, data)
        ns = time.monotonic_ns() - t
        expected = {"move": 3, "add": 1 + loops*32, "multiply": pow(3, loops*32, 2**64),
                    "load": 7, "loadPair": 7, "vectorAdd": loops*32 % 256}.get(name, 1)
        if value != expected or data[0] != (3 if name in ("store", "storePair") else 7) or data[1] != (1 if name == "storePair" else 9):
            raise ValueError(name)
        print(json.dumps(dict(trial=trial, op=name, groups=loops*32, ns=ns)))
