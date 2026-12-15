import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";

function median(values){
  assert(values.length&&values.every(x=>Number.isFinite(x)&&x>=0));
  const a=values.toSorted((x,y)=>x-y);
  return (a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2;
}
export function hostTier(app,rows){
  assert(["keys","pi"].includes(app));
  const n=app==="keys"?1:4;
  assert.equal(rows.length,4*n);
  const runs=[13,1,1,13].map((budget,i)=>{
    const group=rows.slice(i*n,(i+1)*n);
    for(const [j,row] of group.entries()){
      assert.equal(row.budget,budget*1e6);
      assert.equal(row.mask,"all");
      assert(!row.heatMode&&!row.counters);
      if(app==="pi"){
        assert.equal(row.interval,20);
        assert.equal(row.pass,j);
      }
    }
    if(app==="pi"){
      const active=group.slice(1);
      return {tasks:median(active.map(r=>r.search+r.edit+r.verify+r.sqlite)),
        cpuMs:median(active.map(r=>r.cpuMs))};
    }
    const [{data,cpuMs}]=group;
    assert.equal(data.length,24);
    const result={cpuMs};
    for(const host of [false,true]){
      const keys=data.filter(k=>k.host===host);
      assert.deepEqual(keys.map(k=>k.seed),Array.from({length:12},(_,k)=>k+1));
      result[host?"worker":"guest"]=median(keys.map(k=>k.ms));
    }
    return result;
  });
  return Object.fromEntries(Object.keys(runs[0]).map(k=>{
    const values=runs.map(r=>r[k]);
    const stock=median([values[0],values[3]]),early=median(values.slice(1,3));
    return [k,{values,stock,early,pct:+((early/stock-1)*100).toFixed(2)}];
  }));
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  for(const app of ["keys","pi"]){
    const file=process.argv[2]?`${process.argv[2]}/${app}.jsonl`
      :new URL(`../docs/benchmarks/host-tier-${app}.jsonl`,import.meta.url);
    const rows=readFileSync(file,"utf8").trim().split("\n").map(line=>JSON.parse(line));
    console.log(app,JSON.stringify(hostTier(app,rows)));
  }
}
