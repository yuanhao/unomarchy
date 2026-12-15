import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";

const read=name=>readFileSync(new URL("../docs/benchmarks/candidate-"+name+".jsonl",import.meta.url),"utf8").trim().split("\n").map(line=>JSON.parse(line));
function median(values){
  assert(values.length&&values.every(x=>Number.isFinite(x)&&x>=0));
  const a=values.toSorted((a,b)=>a-b);
  return (a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2;
}
const p95=values=>values.toSorted((a,b)=>a-b)[Math.ceil(.95*values.length)-1];
const compare=(a,b)=>({before:median(a),after:median(b),wins:a.filter((v,i)=>v>b[i]).length,pairs:a.length});
export function paired(rows,names,round,kind,metrics){
  assert.equal(rows.length,20*names.length);
  const result={};
  for(const name of names){
    const block=rows.filter(r=>(r.name??"pi")===name);
    assert.equal(block.length,20);
    const a=[],b=[];
    for(let i=0;i<20;i+=2){
      const turn=i/2%5;
      const pair=block.slice(i,i+2);
      for(const row of pair){
        assert.equal(row[round],turn);
        if("reverse" in row)assert.equal(row.reverse,i>=10);
      }
      const flip=Boolean(turn%2)!==(i>=10);
      const order=kind==="raw"?[false,true]:kind==="stock"?["stock","browser"]:["gnu","browser"];
      assert.deepEqual(pair.map(r=>r[kind==="raw"?"raw":"mode"]),flip?order.toReversed():order);
      if(kind==="raw")assert.deepEqual(pair[0].sizes,pair[1].sizes);
      if(!turn)continue;
      a.push(pair[Number(flip)]);b.push(pair[Number(!flip)]);
    }
    result[name]=Object.fromEntries(metrics.map(k=>[k,compare(a.map(r=>r[k]),b.map(r=>r[k]))]));
  }
  return result;
}
export function pace(rows){
  assert.equal(rows.length,32);
  const report={};
  for(const app of ["foot","chromium"]){
    const block=rows.filter(r=>r.app===app);
    assert.equal(block.length,16);
    for(const [i,row] of block.entries()){
      assert.equal(row.reverse,i>=8);
      assert.equal(row.pair,Math.floor(i/2)%4);
      assert.equal(row.paced,(i%2===1)!==(row.pair%2===1)!==row.reverse);
      assert.equal(row.samples.length,11);
      assert(row.samples.every(([ms,commit,read,n])=>ms>=commit&&ms>=read&&commit>=0&&read>=0&&n>=1));
    }
    // The trigger key arrived before the work was submitted.
    const ms=r=>r.samples.slice(1).map(s=>s[0]);
    const [a,b]=[false,true].map(flag=>block.filter(r=>r.paced===flag));
    report[app]={
      pooledP95:[p95(a.flatMap(ms)),p95(b.flatMap(ms))],
      typicalKey:compare(a.flatMap(ms),b.flatMap(ms)),
      perBurstMedian:compare(a.map(r=>median(ms(r))),b.map(r=>median(ms(r)))),
      totalBackgroundMs:compare(a.map(r=>r.totalMs),b.map(r=>r.totalMs))
    };
  }
  return report;
}
const launchOrder=["stock","combined","combined","stock","combined","stock","stock","combined"];

export function searchPixels(rows){
  assert.equal(rows.length,launchOrder.length);
  for(const [i,row] of rows.entries()){
    assert.equal(row.index,i);
    assert.equal(row.mode,launchOrder[i]);
    assert.equal(row.samples.length,40);
    assert(row.samples.every(ms=>Number.isFinite(ms)&&ms>0));
  }
  const [a,b]=["stock","combined"].map(mode=>rows.filter(r=>r.mode===mode));
  const stats=(group,fn)=>group.map(row=>fn(row.samples));
  const pooled=(group,fn)=>fn(group.flatMap(row=>row.samples));
  return {
    median:[pooled(a,median),pooled(b,median)],
    p95:[pooled(a,p95),pooled(b,p95)],
    perLaunchMedian:compare(stats(a,median),stats(b,median)),
    perLaunchP95:compare(stats(a,p95),stats(b,p95))
  };
}

export function guestJS(rows){
  assert.equal(rows.length,16);
  for(const [i,row] of rows.entries()){
    assert.equal(row.mode,launchOrder[i%8]);
    assert.equal(row.index,i%4);
    assert.equal(row.check,-12925196);
    assert.equal(row.rounds.length,4);
    assert(row.rounds.every(r=>r.length===3&&r.every(x=>Number.isFinite(x)&&x>=0)));
  }
  const [a,b]=["stock","combined"].map(mode=>rows.filter(r=>r.mode===mode));
  const metric=fn=>compare(a.map(fn),b.map(fn));
  const total=i=>metric(row=>row.rounds.reduce((sum,r)=>sum+r[i],0));
  return {
    search:total(0),jsonSort:total(1),integer:total(2),
    all:metric(row=>row.rounds.flat().reduce((x,y)=>x+y,0)),wall:metric(row=>row.wall)
  };
}
export function summary(){
  return {
    assets:paired(read("assets"),["primary","additional","wallpaper"],"pair","raw",["ms"]),
    filter:paired(read("filter"),["logs","random"],"pair","gnu",["ms","decodeMs"]),
    agent:paired(read("pi"),["pi"],"turn","stock",["archive","decode","workflow","search"]),
    guestJS:guestJS(read("js")),
    searchPixels:searchPixels(read("search")),
    pace:pace(read("pace"))
  };
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)console.log(JSON.stringify(summary(),null,2));
