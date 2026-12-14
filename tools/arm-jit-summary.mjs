// Summarize repeated unprofiled pairs only. Keep the two launches separate.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

function median(values) {
  const sorted=[...values].sort((a,b)=>a-b);
  return (sorted[Math.floor((values.length-1)/2)]+sorted[Math.floor(values.length/2)])/2;
}

export function summarizeArm(rows) {
  if(!rows.length || rows.length%2) throw Error("Expected complete launch pairs");
  const groups=new Map();
  for(let i=0;i<rows.length;i++){
    const r=rows[i], key=r.mode+"/"+r.trial;
    if(r.trial!==i%2+1 || (i%2 && r.mode!==rows[i-1].mode)) throw Error("Unpaired launches");
    if(r.totals || r.tiers || r.files) throw Error("Separate profiled runs");
    if(r.jit?.failed!==0 || r.jit?.refused!==0 ||
        ![r.wall,r.objects,r.math,r.jit.compiled,r.jit.compileMs].every(n=>Number.isFinite(n)&&n>=0) ||
        (r.mode==="interpreter") !== (r.jit.compiled===0)) throw Error("Invalid trial");
    if(!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(r);
  }
  return [...groups].map(([key,group])=>{
    const med=f=>median(group.map(f));
    return {key,n:group.length,wall:med(r=>r.wall),objects:med(r=>r.objects),math:med(r=>r.math),
      script:med(r=>r.objects+r.math),compiled:med(r=>r.jit.compiled),compileMs:med(r=>r.jit.compileMs)};
  });
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const rows=process.argv.slice(2).flatMap(path=>readFileSync(path,"utf8").trim().split(/\r?\n/).map(s=>JSON.parse(s)));
  console.table(summarizeArm(rows));
}
