// Only use via --import in a disposable benchmark process. The CPU workers
// embed the translator as a data URL, independent of the host SDK module.
import {createHash} from "node:crypto";
import {appendFileSync} from "node:fs";
import {threadId,isMainThread} from "node:worker_threads";
import {compact} from "./arm-stack.mjs";
const trace=process.env.UNO_JIT_TRACE;
if(!isMainThread){
  let active=false;
  const stats={tee:0,address:0};
  WebAssembly.Module=new Proxy(WebAssembly.Module,{construct(M,args,newTarget){
    const bytes=args[0];
    if(args.length!==1 || !(bytes instanceof Uint8Array) || bytes.length<100 || bytes.length>=1000000)
      return Reflect.construct(M,args,newTarget);
    const output=trace?bytes:compact(bytes,stats);
    const mod=Reflect.construct(M,[output],newTarget);
    if(trace && M.exports(mod).some(e=>e.name==="f"))
      appendFileSync(trace,[threadId,bytes.length,createHash("sha256").update(bytes).digest("hex")].join(" ")+"\n");
    if(output!==bytes && !active){
      active=true;
      console.error("stack rewrite active on worker",threadId);
    }
    return mod;
  }});
}
