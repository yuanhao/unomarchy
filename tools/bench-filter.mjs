import {createKernel} from "unkernel/node";
import {resolve} from "node:path";

import {desktopFilters} from "../site/fast-filters.mjs";
const vm=await createKernel({worker:true,shm:true,cpus:4,memoryMiB:1536,distro:resolve("arch-next.erofs"),commands:desktopFilters()});
async function sh(cmd,fail=false){
  const r=await vm.exec("bash",["-ec","set -o pipefail; cd /tmp; "+cmd],{signal:AbortSignal.timeout(90000)});
  if((r.exitCode!==0)!==fail)throw Error(cmd.slice(0,40)+" "+String(r.stderr).slice(-200));
}

try{
  const variants={gnu:"gzip -n -6 -c",browser:"uno-gzip"};
  await sh("uno-gzip < /dev/null | gzip -dc | cmp - /dev/null");
  await sh("uno-gzip --bad </dev/null >/dev/null",true);
  await sh("printf test | gzip -c >tmp.gz; head -c -1 tmp.gz | uno-gzip -d >/dev/null",true);
  await sh("head -c 33554433 /dev/zero | uno-gzip >/dev/null",true);
  await sh("head -c 33554433 /dev/zero | gzip -c | uno-gzip -d >/dev/null",true);
  for(const name of ["logs","random"]){
    await sh(`python3 - <<'PY'
import random
data=b"".join(b'{"file":"index.ts","line":%d,"found":true,"id":"%08x"}\\n' % (i,(i*2654435761)&0xffffffff) for i in range(4096))
open("fixture","wb").write(random.Random(42).randbytes(4194304) if "${name}"=="random" else (data*25)[:4194304])
PY`);
    for(let pair=0;pair<5;pair++){
      const order=Object.keys(variants);
      if(Boolean(pair%2)!==process.argv.includes("--reverse"))order.reverse();
      for(const mode of order){
        const t=performance.now();
        await sh(variants[mode]+" < fixture > out.gz");
        const ms=+(performance.now()-t).toFixed(2);
        await sh("gzip -dc out.gz | cmp - fixture;test $(stat -c %s fixture) = 4194304");
        const start=performance.now();
        await sh((mode==="gnu"?"gzip -dc":"uno-gzip -d")+" < out.gz > plain");
        const decodeMs=+(performance.now()-start).toFixed(2);
        await sh("cmp plain fixture");
        console.log(JSON.stringify({name,pair,mode,ms,decodeMs}));
      }
    }
  }
}finally{await vm.stop()}
