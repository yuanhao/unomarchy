import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
export function summarize(rows,candidate){
  assert.ok(["mixed","wasi","dual","decode"].includes(candidate));
  const control=candidate==="decode"?"mixed":"stock";
  if(candidate==="decode") candidate="dual";
  assert.equal(rows.length,20);
  const median=a=>{const b=a.toSorted((x,y)=>x-y);return (b[3]+b[4])/2};
  const results={};
  for(const field of ["search","archive",...(candidate==="dual"?["decode"]:[]),"workflow"]){
    const pairs=[];
    for(const run of [1,2])for(let turn=0;turn<=4;turn++){
      const group=rows.filter(x=>x.run===run&&x.turn===turn);
      assert.equal(group.length,2);
      const pair=[control,candidate].map(mode=>group.find(x=>x.mode===mode)?.[field]);
      assert.ok(pair.every(x=>Number.isFinite(x)&&x>0));
      if(turn)pairs.push(pair);
    }
    const a=median(pairs.map(p=>p[0])),b=median(pairs.map(p=>p[1]));
    results[field]={[control]:+a.toFixed(2),candidate:+b.toFixed(2),faster:pairs.filter(([x,y])=>y<x).length,changePct:+((b/a-1)*100).toFixed(1)};
  }
  return results;
}
export function readTrials(candidate){
  return readFileSync(new URL("../docs/hybrid-"+candidate+".jsonl",import.meta.url),"utf8").trim().split("\n").map(JSON.parse);
}
if(import.meta.main)for(const mode of ["mixed","wasi","dual","decode"])console.log(mode,summarize(readTrials(mode),mode));
