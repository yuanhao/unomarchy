"""Disposable Linux guest. Return every matching file and line in stable order."""
import json
import socket
import struct
import subprocess
from pathlib import Path
from time import perf_counter as clock

paths = []
for name, text in json.loads(Path("fixture.json").read_bytes()):
    p = Path(name)
    assert not p.is_absolute() and ".." not in p.parts
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_bytes(text.encode())
    paths.append(name)
assert len(paths) == 113

def measure(fn):
    start = clock()
    result = fn()
    return result, round((clock() - start) * 1000, 3)

def grep(term):
    r = subprocess.run(["grep", "-nHF", "--", term, *paths], capture_output=True)
    assert r.returncode in (0, 1), r.stderr
    return [[parts[0], int(parts[1])] for line in r.stdout.decode().split("\n") if line
            for parts in [line.split(":", 2)]]

def local(term):
    hits = []
    for name, text in files.items():
        pos, line = 0, 1
        while (hit := text.find(term, pos)) >= 0:
            line += text.count("\n", pos, hit)
            hits.append([name, line])
            end = text.find("\n", hit)
            if end < 0:
                break
            pos, line = end + 1, line + 1
    return hits

def call(**data):
    raw = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()
    assert len(raw) <= 1048576
    sock.sendall(struct.pack(">I", len(raw)) + raw)
    length, = struct.unpack(">I", reader.read(4))
    return json.loads(reader.read(length))

def prime():
    global sock, reader
    sock = socket.socket(socket.AF_VSOCK, socket.SOCK_STREAM)
    sock.settimeout(10)
    sock.connect((2, 5070))
    reader = sock.makefile("rb")
    assert call(op="load", version=0, entries=list(files.items())) == len(paths)

files, read_ms = measure(lambda: {n: Path(n).read_bytes().decode() for n in paths})
_, transfer_ms = measure(prime)
version = 0
marker = "unomarchy_edited_fixture_429"
path = paths[0]
original = files[path]
samples, edits = [], []
methods = [grep, local, lambda term: call(op="find", version=version, term=term)]
for i, term in enumerate(["wor", "work", "worker", "worker.", "worker.postMessage",
                          "Wayland", marker, "createKernel", "WebSocket", "onmessage",
                          marker, "requestAnimationFrame", "performance.now", "worker", "worker."]):
    if i in (6, 10):
        version += 1
        text = original + "\n// " + marker + "\n" if i == 6 else original
        Path(path).write_bytes(text.encode())
        def refresh():
            files[path] = Path(path).read_bytes().decode()
        _, refresh_ms = measure(refresh)
        reply, patch_ms = measure(lambda: call(op="edit", version=version, path=path, body=files[path]))
        assert reply == version
        assert call(op="find", version=version-1, term=term) is None
        edits.append(dict(refresh=refresh_ms, patch=patch_ms))
    data = {}
    for j in range(3):
        k = (i+j) % 3
        data[k] = measure(lambda: methods[k](term))
    assert data[0][0] == data[1][0] == data[2][0], term
    if term == marker:
        assert len(data[0][0]) == (1 if i == 6 else 0)
    samples.append(dict(term=term, hits=len(data[0][0]), grep=data[0][1],
                        local=data[1][1], host=data[2][1]))
print(json.dumps(dict(files=len(paths), read=read_ms, transfer=transfer_ms, samples=samples, edits=edits)))
