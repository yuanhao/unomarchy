import {readFileSync} from "node:fs";
import assert from "node:assert/strict";

const read=name=>readFileSync(new URL("../docs/benchmarks/affinity-"+name+".jsonl",import.meta.url),"utf8")
  .trim().split("\n").map(line=>JSON.parse(line));
function median(a){
  assert(a.length&&a.every(Number.isFinite));
  const sorted=a.toSorted((x,y)=>x-y);
  return (sorted[Math.floor((a.length-1)/2)]+sorted[Math.floor(a.length/2)])/2;
}
const keys=read("keys"),pi=read("pi");
const order=["all","0-1","0-1","all"];
assert.deepEqual(keys.map(r=>r.mask),order);
assert.equal(pi.length,order.length*4);
pi.forEach((s,i)=>{
  assert.equal(s.mask,order[Math.floor(i/4)]);
  assert.equal(s.pass,i%4);
});
for(const run of keys){
  for(const [name,flag] of [["local",false],["worker",true]]){
    const queries=run.data.filter(s=>s.host===flag);
    assert.deepEqual(queries.map(s=>s.seed),Array.from({length:12},(_,i)=>i+1));
    run[name]=median(queries.map(s=>s.ms));
  }
}
for(const run of pi)run.total=run.search+run.edit+run.verify+run.sqlite;
function summarize(rows,fields){
  for(const mask of ["all","0-1"]){
    const subset=rows.filter(s=>s.mask===mask);
    const columns=[...fields,"compiled","compileMs","cpuMs"];
    console.log(mask,Object.fromEntries(columns.map(k=>[k,+median(subset.map(s=>s[k])).toFixed(2)])));
  }
}
summarize(keys,["local","worker"]);
summarize(pi.filter(s=>s.pass!==0),["total","search","edit","verify","sqlite"]);
