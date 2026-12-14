"""Guest-only differential test. Check all lanes, wraparound, aliasing and NZCV."""
import ctypes
import random
from pathlib import Path
import subprocess

source = [".text"]
cases = []
for op in ("add", "sub"):
    for shape in ("16b", "8h", "4s", "2d", "8b", "4h", "2s"):
        for d, n, m in [(0, 1, 2), (31, 31, 0), (1, 31, 1), (0, 0, 0)]:
            name = f"case_{len(cases)}"
            cases.append((name, op, shape, n == m))
            source.append(f"""
.global {name}
{name}:
    ldr q{n}, [x0]
    ldr q{m}, [x1]
    cmp xzr, xzr
    {op} v{d}.{shape}, v{n}.{shape}, v{m}.{shape}
    str q{d}, [x2]
    mrs x0, nzcv
    ret
""")
Path("/tmp/check.s").write_text("\n".join(source))
subprocess.run(["as", "-o", "/tmp/check.o", "/tmp/check.s"], check=True)
subprocess.run(["ld", "-shared", "-o", "/tmp/check.so", "/tmp/check.o"], check=True)
lib = ctypes.CDLL("/tmp/check.so")
rng = random.Random(42)
samples = [(bytes([255])*16, bytes([1])*16), (bytes(16), bytes([255])*16)]
samples += [(rng.randbytes(16), rng.randbytes(16)) for _ in range(32)]
for name, op, shape, same in cases:
    fn = getattr(lib, name)
    fn.argtypes = [ctypes.c_void_p] * 3
    fn.restype = ctypes.c_uint64
    size = 1 << "bhsd".index(shape[-1])
    for a, b in samples:
        out = ctypes.create_string_buffer(16)
        assert fn(a, b, out) == 0x60000000
        expected = bytearray(16)
        for i in range(0, int(shape[:-1])*size, size):
            x = int.from_bytes((b if same else a)[i:i+size], "little")
            y = int.from_bytes(b[i:i+size], "little")
            z = (x+y if op == "add" else x-y) % (1 << (size*8))
            expected[i:i+size] = z.to_bytes(size, "little")
        assert out.raw == expected, (name, op, shape, out.raw.hex(), expected.hex())
print(len(cases)*len(samples))
