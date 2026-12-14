"""Offline check of opt-in bulk calls in a disposable ARM64 VM."""
import ctypes as c
import json
import mmap
import random
import sys
import time
import zlib

def mapped(name):
    with open("/dev/shm/"+name,"r+b") as f:
        return mmap.mmap(f.fileno(),0)

src=mapped("bulk-in")
dst=mapped("bulk-out")
address=lambda m:c.addressof(c.c_char.from_buffer(m))
a,b=address(src),address(dst)
lib=c.CDLL(None)
lib.memcpy.argtypes=[c.c_void_p,c.c_void_p,c.c_size_t]
lib.memcpy.restype=c.c_void_p
lib.memchr.argtypes=[c.c_void_p,c.c_int,c.c_size_t]
lib.memchr.restype=c.c_void_p
def local(op,n):
    if op=="copy":
        lib.memcpy(b,a,n)
        return n
    if op=="scan":
        return (lib.memchr(a,0,n) or a-1)-a
    data=zlib.compress(src[:n],6,wbits=31)
    dst[:len(data)]=data
    return len(data)

def remote(request):
    print(request,flush=True)
    return int(sys.stdin.readline())

profile=sys.argv[2]
for n in [4096,65536,1048576,4194304]:
    data=(b"const value = files.filter(item => item.active);\n"*(n//16+1))[:n-1]+b"\0"
    if profile=="random":
        data=random.Random(42).randbytes(n)
    if profile=="logs":
        data=(b"".join(b'{"file":"index.ts","line":%d,"found":true,"id":"%08x"}\n' % (i,(i*2654435761)&0xffffffff) for i in range(4096)) * (n//180000+1))[:n]
    assert len(data)==n
    src[:n]=data
    for op in (["scan","copy","gzip"] if profile=="text" else ["gzip"]):
        modes=["guest","native"] if op=="gzip" else ["guest","native","wasm"]
        for turn in range(int(sys.argv[1])+1):
            order=modes[turn%len(modes):]+modes[:turn%len(modes)]
            for mode in order:
                if op!="scan":
                    dst[0]=0
                    dst[n-1]=1
                request=f"{mode} {op} {n}"
                start=time.monotonic_ns()
                if profile=="text":
                    result=local(op,n) if mode=="guest" else remote(request)
                elif mode=="guest":
                    packed=zlib.compress(data,6,wbits=31)
                    result=len(packed)
                else:
                    src[:n]=data
                    result=remote(request)
                    packed=dst[:result]
                ns=time.monotonic_ns()-start
                if op=="scan":
                    assert result==n-1
                elif op=="copy":
                    assert result==n and dst[:n]==data
                else:
                    assert 0<result<=len(dst) and zlib.decompress(dst[:result] if profile=="text" else packed,31)==data
                print(json.dumps(dict(profile=profile,n=n,op=op,turn=turn,mode=mode,ns=ns,result=result)),flush=True)
print("DONE",flush=True)
