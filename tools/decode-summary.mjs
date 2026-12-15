import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";
import {clockFields,stride} from "./decode-clock.mjs";

export function aggregate(rows,period){
  assert(rows.length&&[64,256].includes(period));
  const sum=fn=>rows.reduce((n,r)=>n+fn(r),0);
  const c=Object.fromEntries(clockFields.map(k=>[k,sum(r=>r.clock[k])]));
  const cpuNs=sum(r=>r.cpuUs)*1000;
  // Match each timer pair with an empty pair. Clip both at 10 us before
  // subtraction to reduce amplification of OS preemption by the stride.
  const baseline=(c.controlNs-c.controlTailNs)/c.controls;
  const repeat=(c.repeatNs-c.repeatTailNs-c.repeat*baseline)*period;
  const other=(c.ns-c.tailNs-c.other*baseline)*period;
  const percent=ns=>+(100*ns/cpuNs).toFixed(2);
  return {actions:rows.length,samples:c.other+c.repeat,emptyNs:Math.round(baseline),
    meanMs:+(sum(r=>r.ms)/rows.length).toFixed(2),
    repeatMsPerAction:+(repeat/1e6/rows.length).toFixed(2),
    repeatPct:percent(repeat),rawRepeatPct:percent(c.repeatNs*period),
    allDecodePct:percent(other+repeat),resetPct:percent(c.resetNs)};
}
export function summarizeClock(app,rows){
  assert(["keys","pi"].includes(app));
  const n=app==="keys"?1:4;
  assert.equal(rows.length,n*4);
  const groups={};
  function record(period,name,row){
    assert(row.cpuUs>0&&Number.isFinite(row.ms)&&row.ms>=0);
    const c=row.clock;
    assert(clockFields.every(k=>Number.isSafeInteger(c[k])&&c[k]>=0));
    assert(Math.abs(c.controls-c.other-c.repeat)<=4);
    assert(c.tailNs<=c.ns&&c.repeatTailNs<=c.repeatNs&&c.controlTailNs<=c.controlNs);
    ((groups[period]??={})[name]??=[]).push(row);
  }
  for(const [i,row] of rows.entries()){
    const slot=Math.floor(i/n),period=stride(row.heatMode);
    assert.equal(period,[64,256,256,64][slot]);
    assert.equal(row.mask,"all");
    if(app==="keys"){
      assert.equal(row.data.length,24);
      const samples=[[],[]];
      for(const [j,key] of row.data.entries()){
        assert.equal(key.host,(j%2===0)!==(Math.floor(j/2)%2===0)!==(slot>=2));
        const group=samples[Number(key.host)];
        assert.equal(key.seed,group.length+1);
        group.push(key);
        record(period,key.host?"worker":"guest",key);
      }
      for(const key of samples[0].toSorted((a,b)=>b.ms-a.ms).slice(0,3))
        record(period,"slowestGuestQuartile",key);
    }else{
      assert.equal(row.pass,i%n);
      assert.equal(row.interval,20);
      if(!row.pass)continue;
      for(const name of ["search","edit","verify","sqlite"]){
        const sample={...row.tasks[name],ms:row[name]};
        record(period,name,sample);
        record(period,"allTasks",sample);
      }
    }
  }
  for(const [period,group] of Object.entries(groups))
    for(const [name,data] of Object.entries(group))group[name]=aggregate(data,+period);
  return groups;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  for(const app of ["keys","pi"]){
    const file=process.argv[2]?`${process.argv[2]}/${app}.jsonl`
      :new URL(`../docs/benchmarks/decode-clock-${app}.jsonl`,import.meta.url);
    const rows=readFileSync(file,"utf8").trim().split("\n").map(line=>JSON.parse(line));
    console.log(app,JSON.stringify(summarizeClock(app,rows)));
  }
}
