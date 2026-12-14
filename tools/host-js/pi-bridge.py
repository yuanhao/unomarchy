"""Single-client benchmark bridge in an isolated guest with a fixed source tree."""
import json
import os
import socket
import struct
import subprocess
import time
from pathlib import Path

def timed(fn):
    start = time.perf_counter()
    result = fn()
    return result, round((time.perf_counter() - start) * 1000, 2)

def host(msg):
    raw = json.dumps(msg, separators=(",", ":"), ensure_ascii=False).encode()
    link.sendall(struct.pack(">I", len(raw)) + raw)
    length, = struct.unpack(">I", reader.read(4))
    return json.loads(reader.read(length))

def guest(msg):
    child.stdin.write(json.dumps(msg, ensure_ascii=False) + "\n")
    child.stdin.flush()
    return json.loads(child.stdout.readline())

entries = json.loads(Path("fixture.json").read_bytes())
prime = dict(op="load", version=0, entries=entries)
link = socket.socket(socket.AF_VSOCK, socket.SOCK_STREAM)
link.settimeout(10)
link.connect((2, 5070))
reader = link.makefile("rb")
n, host_ms = timed(lambda: host(prime))
assert n == len(entries)
child = subprocess.Popen(["/mnt/runtime/node", "cli.mjs"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
n, guest_ms = timed(lambda: guest(prime))
assert n == len(entries)
for name in ("request", "response"):
    os.mkfifo(name, 0o600)
Path("ready").write_text(json.dumps(dict(hostMs=host_ms, guestMs=guest_ms)))
while True:
    with open("request") as f:
        mode, op, term = f.readline().split()
    assert mode in ("guest", "host") and op in ("find", "tokens", "indexed")
    data, elapsed = timed(lambda: (host if mode == "host" else guest)(dict(op=op, term=term, version=0)))
    assert data
    with open("response", "w") as f:
        print(json.dumps(dict(ms=elapsed, data=data)), file=f)
