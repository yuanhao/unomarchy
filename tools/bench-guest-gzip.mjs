import {createKernel} from "unkernel/node";
import {resolve} from "node:path";
import {gzipGuestFile} from "./guest-gzip.mjs";
const vm=await createKernel({worker:true,shm:true,cpus:4,memoryMiB:1024,distro:resolve("arch-next.erofs")});
async function sh(cmd){
  const r=await vm.exec("bash",["-ec","set -o pipefail; cd /tmp; "+cmd],{signal:AbortSignal.timeout(90000)});
  if(r.exitCode!==0)throw Error(String(r.stderr).slice(-150)||"File check failed");
}
try{
  for(const profile of ["logs","random"]){
    await sh(`python3 - <<'PY'
import random
data=b"".join(b'{"file":"index.ts","line":%d,"found":true,"id":"%08x"}\\n' % (i,(i*2654435761)&0xffffffff) for i in range(4096))
open("fixture","wb").write(random.Random(42).randbytes(4194304) if "${profile}"=="random" else (data*25)[:4194304])
PY`);
    for(const n of [1048576,4194304]){
      await sh("head -c "+n+" fixture > 'input file'");
      for(let turn=0;turn<=4;turn++)for(const accelerate of turn%2?[true,false]:[false,true]){
        const start=performance.now();
        const mode=await gzipGuestFile(vm,"/tmp/input file","/tmp/output.gz",{accelerate});
        const ms=+(performance.now()-start).toFixed(2);
        if(mode!==(accelerate?"host":"guest"))throw Error("Unexpected route "+mode);
        await sh("gzip -dc output.gz | cmp - 'input file'; rm output.gz; test -z \"$(ls /dev/shm/bulk-* 2>/dev/null || true)\"");
        console.log(JSON.stringify({profile,n,turn,mode,ms}));
      }
    }
  }
  await sh("printf test > small; printf keep > existing");
  if(await gzipGuestFile(vm,"/tmp/small","/tmp/small.gz")!=="guest")throw Error("Small file route");
  for(const input of ["small","input file"]){
    let rejected=false;
    try{await gzipGuestFile(vm,"/tmp/"+input,"/tmp/existing")}catch{rejected=true}
    if(!rejected) throw Error("Clobbered destination");
  }
  await sh("gzip -dc small.gz | cmp - small; test \"$(cat existing)\" = keep; test -z \"$(ls /dev/shm/bulk-* existing.part-* 2>/dev/null || true)\"");
}finally{await vm.stop()}
