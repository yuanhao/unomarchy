import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";

const names=["shell-sort","git-search","vim-edit","sqlite","python","gzip","image","chromium-start","chromium-script"];
const costs=["auto","late","late","auto","late","auto","auto","late"];
const ops=["nop","move","add","xor","multiply","load","store","loadPair","storePair","branch","compareBranch","vectorAdd"];
const median=values=>{
  if(!values.length || !values.every(n=>Number.isFinite(n)&&n>=0)) throw Error("Invalid samples");
  const a=values.toSorted((a,b)=>a-b);
  return (a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2;
};

export function summarizeApps(rows){
  if(rows.length!==costs.length*names.length) throw Error("Incomplete comparison");
  rows.forEach((r,i)=>{
    const run=Math.floor(i/names.length), index=i%names.length;
    const reverse=run%4>=2;
    const key=names[reverse && index<7 ? 6-index : index];
    if(r.registers || r.vector || (r.threshold??131072)!==131072 || r.mode!=="time" || r.reverse!==reverse || r.name!==key || r.cost!==costs[run] || !(r.ms>0))
      throw Error("Mismatched timing row "+i);
  });
  return names.map(name=>{
    const group=rows.filter(r=>r.name===name);
    const auto=median(group.filter(r=>r.cost==="auto").map(r=>r.ms));
    const late=median(group.filter(r=>r.cost==="late").map(r=>r.ms));
    let wins=0;
    for(let i=0;i<group.length;i+=2){
      const pair=Object.fromEntries(group.slice(i,i+2).map(r=>[r.cost,r.ms]));
      wins+=Number(pair.late<pair.auto);
    }
    return {name,auto,late,changePct:+(100*(late/auto-1)).toFixed(1),wins};
  });
}

export function summarizeFamilies(rows){
  if(rows.length!==ops.length*16) throw Error("Incomplete family run");
  rows.forEach((r,i)=>{
    const pass=Math.floor(i/ops.length),trial=pass%4;
    if(r.registers || r.vector || r.trial!==trial || r.jit!==(pass>=4&&pass<12) ||
       r.op!==ops[trial%2?ops.length-1-i%ops.length:i%ops.length] ||
       r.groups!==8000096 || !(r.ns>0)) throw Error("Mismatched family row "+i);
  });
  return ops.map(op=>{
    const ns=jit=>+median(rows.filter(r=>r.op===op&&r.jit===jit).map(r=>r.ns/r.groups)).toFixed(3);
    return {op,interpreter:ns(false),adaptive:ns(true)};
  });
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const read=name=>readFileSync(process.argv[2]?resolve(process.argv[2],name+".jsonl"):new URL("../docs/"+name+".jsonl",import.meta.url),"utf8").trim().split(/\r?\n/).map(line=>JSON.parse(line));
  console.table(summarizeFamilies(read("arm-family")));
  console.table(summarizeApps(read("app-times")));
}
