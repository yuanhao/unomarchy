import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";

const median=values=>{
  assert(values.length&&values.every(x=>Number.isFinite(x)&&x>=0));
  const a=values.toSorted((x,y)=>x-y);
  return (a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2;
};
export function summarizeHeat(app,rows,candidate="charge4"){
  assert(["keys","pi"].includes(app));
  const n=app==="pi"?4:1;
  assert(["charge4","ring64"].includes(candidate));
  const probe=candidate==="ring64"?"ring64count":"count";
  const order=[probe,"stock",candidate,candidate,"stock",probe];
  assert.equal(rows.length,order.length*n);
  const runs=order.map((mode,i)=>{
    const group=rows.slice(i*n,(i+1)*n);
    for(const [j,row] of group.entries()){
      assert.equal(row.mask,"all");
      assert.equal(row.heatMode,mode);
      assert.equal(Boolean(row.counters),mode===probe);
      if(n===4){
        assert.equal(row.pass,j);
        assert.equal(row.interval,20);
      }else{
        assert.equal(row.data.length,24);
        for(const h of [false,true])assert.deepEqual(row.data.filter(s=>s.host===h).map(s=>s.seed),
          Array.from({length:12},(_,i)=>i+1));
      }
    }
    const measured=n===4?group.slice(1):group;
    return {mode,measured};
  });
  const samples=runs.filter(r=>r.mode===probe).flatMap(r=>r.measured.map(s=>s.counters));
  for(const c of samples){
    assert(Object.values(c).every(v=>Number.isSafeInteger(v)&&v>=0));
    // Snapshots read independent per-worker counters while the VM runs.
    assert(Math.abs(c.decode-c.empty-c.differentPc-c.remapped-c.gone-c.changed)<c.decode*.01);
    assert(Math.abs(c.entries-c.never-c.compiled-c.counting)<c.entries*.01);
    assert(c.lost64k<=c.lost32k&&c.lost32k<=c.lost1k&&c.lost1k<=c.replaced);
    assert(c.at64k<=c.at32k&&c.at32k<=c.at1k&&c.at1k<=c.counting);
  }
  const totals=Object.fromEntries(Object.keys(samples[0]).map(k=>[k,samples.reduce((sum,c)=>sum+c[k],0)]));
  const timings=runs.filter(r=>r.mode!==probe).map(({mode,measured:m})=>{
    const report={mode,compiled:median(m.map(r=>r.compiled)),cpuMs:median(m.map(r=>r.cpuMs))};
    if(app==="pi")report.tasks=median(m.map(r=>r.search+r.edit+r.verify+r.sqlite));
    else for(const h of [false,true]){
      const group=m[0].data.filter(s=>s.host===h);
      const key=h?"worker":"guest";
      report[key]=median(group.map(s=>s.ms));
      report[key+"Compute"]=median(group.map(s=>s.computeMs));
    }
    return report;
  });
  return {totals,timings};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  for(const candidate of ["charge4","ring64"])for(const app of ["keys","pi"]){
    const file=process.argv[2] ? `${process.argv[2]}/${candidate}/${app}.jsonl`
      : new URL(`../docs/benchmarks/live-heat-${candidate}-${app}.jsonl`,import.meta.url);
    const text=readFileSync(file,"utf8");
    console.log(candidate,app,JSON.stringify(summarizeHeat(app,text.trim().split("\n").map(line=>JSON.parse(line)),candidate)));
  }
}
