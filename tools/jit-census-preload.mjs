// Laboratory preload for one fresh Node VM per process. Never installed on the site.
import {appendFileSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {isMainThread,threadId} from "node:worker_threads";

const trace=process.env.UNO_CENSUS;
const now=()=>process.hrtime.bigint();
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
if(trace&&isMainThread){
  writeFileSync(trace,"",{flag:"wx",mode:0o600});
  globalThis.unoMarkJit=(phase,compiled)=>appendFileSync(trace,[now(),phase,compiled].join(" ")+"\n");
}else if(trace){
  WebAssembly.Module=new Proxy(WebAssembly.Module,{construct(M,args,target){
    const bytes=args[0];
    if(args.length!==1||!(bytes instanceof Uint8Array)||bytes.length<100||bytes.length>=1000000)
      return Reflect.construct(M,args,target);
    const start=now();
    const mod=Reflect.construct(M,args,target);
    const end=now();
    if(M.exports(mod).some(e=>e.name==="f")){
      const digest=hash(bytes);
      appendFileSync(trace,[end,threadId,bytes.length,digest,end-start,now()-end].join(" ")+"\n");
    }
    return mod;
  }});
}
