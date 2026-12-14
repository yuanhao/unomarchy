import {readFileSync} from "node:fs";
import assert from "node:assert/strict";

const read=name=>readFileSync(new URL("../../docs/benchmarks/host-js-"+name+".jsonl",import.meta.url),"utf8")
  .trim().split("\n").map(line=>JSON.parse(line));
function stats(values){
  assert(values.length&&values.every(x=>Number.isFinite(x)&&x>=0));
  const a=values.toSorted((x,y)=>x-y);
  const mid=Math.floor(a.length/2);
  return {n:a.length,median:(a[mid]+a[Math.floor((a.length-1)/2)])/2,p95:a[Math.ceil(.95*a.length)-1]};
}
const keys=read("keys"),pi=read("pi");
for(const run of keys){
  assert.equal(run.length,24);
  for(let i=0;i<24;i+=2){
    assert.equal(run[i].seed,1+i/2);
    assert.equal(run[i].seed,run[i+1].seed);
    assert.notEqual(run[i].host,run[i+1].host);
  }
}
for(const host of [false,true]){
  const a=keys.flat().filter(s=>s.host===host);
  console.log("keys",host?"host":"guest",stats(a.map(s=>s.ms)),stats(a.map(s=>s.computeMs)));
}
for(const op of ["find","tokens","indexed"]){
  const groups=pi.map(r=>r.samples.filter(s=>s.op===op));
  assert(groups.every(g=>g.length===6));
  const a=groups.flat();
  console.log(op,"host wins",a.filter(s=>s.host.ms<s.guest.ms).length);
  for(const mode of ["guest","host"]){
    console.log(mode,stats(a.map(s=>s[mode].ms)),"six queries",stats(groups.map(g=>g.reduce((n,s)=>n+s[mode].ms,0))));
    if(op==="indexed")console.log("warm",stats(groups.flatMap(g=>g.slice(1).map(s=>s[mode].ms))));
  }
}
