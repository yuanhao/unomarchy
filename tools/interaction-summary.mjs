import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
export const read=name=>readFileSync(new URL("../docs/"+name+".jsonl",import.meta.url),"utf8").trim().split("\n").map(JSON.parse);
function med(values) {
  assert.ok(values.length>0&&values.every(x=>Number.isFinite(x)&&x>=0));
  const sorted=values.toSorted((a,b)=>a-b),mid=sorted.length/2;
  return (sorted[Math.floor(mid)]+sorted[Math.ceil(mid)-1])/2;
}
function metrics(rows,fields){
  return Object.fromEntries(fields.map(k=>[k,med(rows.map(s=>s[k]))]));
}
export function navigation(rows){
  assert.equal(rows.length,2);
  for(const row of rows){
    assert.deepEqual(row.samples.map(s=>s.version),[0,1,1,0,0,1,1,0]);
    assert.deepEqual(row.trace,[["grid","24",400],["clipboard","24",100],["24","none"],["3",""],["4","none"],["99",""],["6","none"],["67",""],["0","none"],["apps","80",400],"Item 390v390",["menu","80",400],"Item 79"]);
  }
  return [0,1].map(version=>{
    const a=rows.flatMap(r=>r.samples).filter(x=>x.version===version);
    return Object.fromEntries(["grid","clipboard","apps","menu"].map(k=>{
      assert.ok(a.every(s=>s[k].mutations===(!version&&["grid","clipboard"].includes(k)?24:0)));
      return [k,med(a.map(s=>s[k].ms))];
    }));
  });
}
export function resize(rows){
  assert.equal(rows.length,40);
  const out=[];
  for(const app of ["foot","chromium"])for(const paced of [false,true]){
    const a=rows.filter(s=>s.app===app&&s.paced===paced);
    for(const reverse of [false,true])assert.deepEqual(a.filter(s=>s.reverse===reverse).map(s=>s.turn),[0,1,2,3,4]);
    assert.ok(a.every(s=>s.issued>0&&s.issued<=60&&(paced||s.issued===60)&&s.acks>0&&s.commits>0));
    out.push({app,paced,...metrics(a.filter(s=>s.turn),["issued","during","acks","commits","settleMs","cpuMs"])});
  }
  return out;
}
export function scroll(rows){
  assert.equal(rows.length,64);
  const out=[];
  for(const busy of [false,true])for(const instant of [false,true]){
    const a=rows.filter(s=>s.busy===busy&&s.instant===instant);
    for(const run of instant?[2,3]:[1,4])assert.deepEqual(a.filter(s=>s.run===run).map(s=>s.turn),[0,1,2,3,4,5,6,7]);
    assert.ok(a.every(s=>s.y===(s.turn%2?0:1440)&&s.commits.length>0&&s.elapsed>=1490));
    out.push({busy,instant,...metrics(a.filter(s=>s.turn>=2).map(s=>({...s,first:s.commits[0]})),["first","quietMs","cpuMs","elapsed"])});
  }
  return out;
}
if(import.meta.main){
  console.table(navigation(read("navigation-trials")));
  console.table(resize(read("wayland-resize")));
  console.table(scroll(read("wayland-wheel")));
}
