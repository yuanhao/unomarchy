import {createKernel,serveWasiPrograms,nodeFs} from "unkernel/node";
import {resolve} from "node:path";
import assert from "node:assert/strict";
const dir=resolve(process.argv[2]);
const gzip=process.argv.includes("--gzip");
const vm=await createKernel({worker:true,shm:true,cpus:4,memoryMiB:1024,distro:resolve("arch-next.erofs"),
  mounts:{"/mnt/lab":{fs:nodeFs(dir),readOnly:true}}});
const server=serveWasiPrograms(vm.vsock,{sharedMemory:true,log:m=>console.error(m.slice(0,200))});
async function sh(cmd){
  const r=await vm.exec("bash",["-ec","set -o pipefail; cd /tmp; "+cmd],{signal:AbortSignal.timeout(60000)});
  if(r.exitCode!==0)throw Error(cmd.slice(0,60)+" "+String(r.stderr).slice(-200));
  return String(r.stdout).trim();
}
try{
  const prefix=gzip?"gzip-":"";
  await sh("cp /mnt/lab/"+prefix+"aarch64-linux-musl arm; cp /mnt/lab/"+prefix+"wasm32-wasi fast.wasm; chmod 755 arm fast.wasm; test -x /usr/lib/kw/kwwasi");
  if(gzip)await sh(`python3 - <<'PY'
import random
data=b"".join(b'{"file":"index.ts","line":%d,"found":true,"id":"%08x"}\\n' % (i,(i*2654435761)&0xffffffff) for i in range(4096))
open("logs","wb").write((data*25)[:4194304])
open("random","wb").write(random.Random(42).randbytes(4194304))
PY`);
  const expected=new Map();
  const names=gzip?["logs","random"]:["mem","fib","fp","sha","interp"];
  for(let turn=0;turn<=4;turn++)for(const name of turn%2?names.toReversed():names){
    for(const mode of turn%2?["fast.wasm","arm"]:["arm","fast.wasm"]){
      const start=performance.now();
      const out=await sh("./"+mode+" "+(gzip?"< "+name+" > result.gz":name));
      const ms=+(performance.now()-start).toFixed(2);
      const value=gzip?await sh("gzip -dc result.gz | cmp - "+name+"; wc -c <result.gz"):out;
      assert.ok(value);
      if(!expected.has(name))expected.set(name,value);
      assert.equal(value,expected.get(name));
      console.log(JSON.stringify({name,turn,mode,ms,value}));
    }
  }
}finally{server.close();await vm.stop()}
