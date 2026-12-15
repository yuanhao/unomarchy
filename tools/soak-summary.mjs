import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";

export function summarizeSoak(rows){
  assert.equal(rows.length,241,"Expected 240 intervals and the final check");
  const gaps=[];
  for(const [i,row] of rows.entries()){
    assert.equal(row.cycle,i);
    assert(Number.isSafeInteger(row.elapsedMs)&&row.elapsedMs>=0);
    if(i){
      const step=row.elapsedMs-rows[i-1].elapsedMs;
      assert(step>0);
      gaps.push(step);
    }
    assert(Number.isSafeInteger(row.rssMiB)&&row.rssMiB>0);
    for(const app of ["foot","chromium"]){
      assert.equal(row[app].length,5);
      assert(row[app].every(n=>Number.isFinite(n)&&n>=0));
    }
  }
  const elapsedMs=rows.at(-1).elapsedMs-rows[0].elapsedMs;
  // setTimeout and the initial start have millisecond granularity.
  assert(elapsedMs>=7200000-1000);
  const results={cycles:rows.length,elapsedMs,longestGapMs:Math.max(...gaps),
    peakSampledRssMiB:Math.max(...rows.map(r=>r.rssMiB)),lastRssMiB:rows.at(-1).rssMiB};
  for(const app of ["foot","chromium"]){
    const times=rows.flatMap(r=>r[app]).sort((a,b)=>a-b);
    const q=p=>times[Math.ceil(p*times.length)-1];
    results[app]={keys:times.length,p50:q(.5),p95:q(.95),p99:q(.99),max:times.at(-1)};
  }
  return results;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const file=process.argv[2]??new URL("../docs/benchmarks/candidate-soak.jsonl",import.meta.url);
  console.log(JSON.stringify(summarizeSoak(readFileSync(file,"utf8").trim().split("\n").map(line=>JSON.parse(line))),null,2));
}
