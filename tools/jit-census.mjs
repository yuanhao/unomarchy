import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";

function parse(line){
  const [stamp,kind,n,hash,elapsed,observer,...extra]=line.split(" ");
  const t=Number(stamp),size=Number(n);
  if(!Number.isSafeInteger(t)||!Number.isSafeInteger(size)||size<0||extra.length)throw Error("Invalid trace");
  if(!hash&&/^(keys|pass[0-3]|end)$/.test(kind))return {t,mark:kind,compiled:size};
  if(!/^\d+$/.test(kind)||!size||!/^[a-f0-9]{64}$/.test(hash)||!/^\d+$/.test(elapsed)||!/^\d+$/.test(observer))
    throw Error("Invalid module event");
  return {t,id:kind,size,hash,ns:Number(elapsed),audit:Number(observer)};
}

// Each invocation has one VM. Retain its history across setup and warm-up only
// to bound the savings available to a cache already populated at measurement.
export function census(text,phases){
  const events=text.trim().split("\n").map(parse).sort((a,b)=>a.t-b.t);
  const seen=new Map(),workers=new Set(),out=[];
  let phase="setup",start=0,base=0,row;
  function reset(){
    row={phase,total:0,bytes:0,ns:0,audit:0,local:0,cross:0,race:0,
      localBytes:0,crossBytes:0,localNs:0,crossNs:0};
  }
  reset();
  for(const e of events){
    if(e.mark){
      if(phase){
        if(phase!=="setup"&&e.mark!=="end")throw Error("Missing end marker");
        out.push({...row,sdk:e.compiled-base,wallMs:start?Math.round((e.t-start)/1e6):null});
      }else if(e.mark==="end")throw Error("Unexpected end marker");
      phase=e.mark==="end"?null:e.mark;
      start=e.t;base=e.compiled;reset();
      continue;
    }
    workers.add(e.id);
    row.total++;row.bytes+=e.size;row.ns+=e.ns;row.audit+=e.audit;
    const key=e.size+":"+e.hash;
    let prior=seen.get(key);
    if(!prior){
      prior={first:e.t,ids:new Set()};
      seen.set(key,prior);
    }else if(prior.first>e.t-e.ns){
      row.race++;
    }else{
      const k=prior.ids.has(e.id)?"local":"cross";
      row[k]++;row[k+"Bytes"]+=e.size;row[k+"Ns"]+=e.ns;
    }
    prior.ids.add(e.id);
  }
  if(phase||out.map(r=>r.phase).join()!==["setup",...phases].join()||!workers.size)
    throw Error("Incomplete trace");
  return {workers:workers.size,out};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const read=file=>readFileSync(resolve(process.argv[2],file),"utf8");
  for(const app of ["keys","pi"])for(let i=1;i<=3;i++){
    const run=app+i;
    const results=read(run+".jsonl").trim().split("\n").map(line=>JSON.parse(line));
    const phases=app==="keys"?["keys"]:["pass0","pass1","pass2","pass3"];
    if(results.length!==phases.length||(app==="keys"?results[0].length!==24:results.some((r,i)=>r.pass!==i)))
      throw Error("Missing workload output");
    const {workers,out}=census(read(run+".trace"),phases);
    if(workers!==4)throw Error("Expected four CPU workers");
    for(const row of out)console.log(JSON.stringify({run,workers,...row}));
  }
}
