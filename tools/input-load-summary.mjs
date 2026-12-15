import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";

const percentile=(values,p)=>values.toSorted((a,b)=>a-b)[Math.ceil(values.length*p)-1];
export function inputLoad(rows,series="load"){
  assert(["load","sweep","burst"].includes(series));
  const sweep=series==="sweep",burst=series==="burst";
  const forward=sweep?[0,1,2,4]:[0,4,3],back=sweep?[4,2,1,0]:[0,3,4];
  const n=burst?2:forward.length;
  assert.equal(rows.length,4*n);
  for(const [i,r] of rows.entries()){
    const reverse=i>=n&&i<3*n;
    assert.equal(r.reverse,reverse);
    if(burst){
      assert.equal(r.workers,4);
      assert.equal(r.adaptive,(i%2===1)!==reverse);
    }else{
      assert.equal(r.adaptive,undefined);
      assert.equal(r.workers,(reverse?back:forward)[i%n]);
    }
    assert(Number.isFinite(r.mibPerSec)&&(r.workers?r.mibPerSec>0:r.mibPerSec===0));
    for(const app of ["foot","chromium"]){
      assert.equal(r[app].samples.length,24);
      assert(r[app].cpuMs>0);
      for(const sample of r[app].samples){
        assert.equal(sample.length,4);
        const [ms,commit,read,checks]=sample;
        assert(sample.every(x=>Number.isFinite(x)&&x>=0));
        assert(ms>=commit&&ms>=read&&checks>=1&&Number.isInteger(checks));
      }
    }
  }
  const key=burst?"adaptive":"workers";
  const values=burst?[false,true]:forward.toSorted((a,b)=>a-b);
  return values.map(value=>{
    const group=rows.filter(r=>r[key]===value);
    const rates=group.map(r=>r.mibPerSec).toSorted((a,b)=>a-b);
    const result={[key]:value,mibPerSec:+((rates[1]+rates[2])/2).toFixed(2)};
    for(const app of ["foot","chromium"]){
      const samples=group.flatMap(r=>r[app].samples);
      const q=(i,p)=>percentile(samples.map(s=>s[i]),p);
      result[app]={p50:q(0,.5),p95:q(0,.95),commit95:q(1,.95),read50:q(2,.5),
        byBoot:group.map(r=>percentile(r[app].samples.map(s=>s[0]),.95))};
      if(burst){
        result[app].first95=percentile(samples.filter((_,i)=>i%8===0).map(s=>s[0]),.95);
        result[app].following95=percentile(samples.filter((_,i)=>i%8!==0).map(s=>s[0]),.95);
      }
    }
    return result;
  });
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const series=process.argv.includes("--burst")?"burst":process.argv.includes("--sweep")?"sweep":"load";
  const file=process.argv.slice(2).find(arg=>!arg.startsWith("--"))
    ??new URL("../docs/benchmarks/input-"+series+".jsonl",import.meta.url);
  console.log(JSON.stringify(inputLoad(readFileSync(file,"utf8").trim().split("\n").map(line=>JSON.parse(line)),series)));
}
