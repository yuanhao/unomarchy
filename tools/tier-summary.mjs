import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";

export function compare(probe,rows){
  const median=a=>{
    const sorted=a.toSorted((x,y)=>x-y);
    return (sorted[2]+sorted[3])/2;
  };
  const names=["sieve","mem","fib","fp","sha","interp","loop6","loop8","loop11","loop14"];
  assert.deepEqual(probe.map(r=>r.name),names);
  assert.equal(rows.length,140);
  return probe.map(({name,instructions,checksum})=>{
    const times={stock:[],charge4:[]};
    for(let i=0;i<7;i++){
      const pair=rows.filter(s=>s.name===name&&s.round===i);
      assert.deepEqual(pair.map(s=>s.variant),i%2?["charge4","stock"]:["stock","charge4"]);
      for(const row of pair){
        assert.equal(row.instructions,instructions);
        assert.equal(row.checksum,checksum);
        assert.ok(Number.isFinite(row.ms)&&row.ms>0);
        if(i)times[row.variant].push(row.ms);
      }
    }
    const stock=median(times.stock),candidate=median(times.charge4);
    return {name,stock,candidate,change:+((candidate/stock-1)*100).toFixed(1),
      wins:times.charge4.filter((v,i)=>v<times.stock[i]).length};
  });
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const read=name=>readFileSync(new URL("../docs/benchmarks/tier-"+name+".jsonl",import.meta.url),"utf8").trim().split("\n").map(line=>JSON.parse(line));
  for(const series of ["pair-a","pair-b"])
    for(const row of compare(read("counts"),read(series)))console.log(series,row.name,row.change,row.wins);
}
