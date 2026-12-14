import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {resolve} from "node:path";
import {reference} from "./v8-workload.mjs";
const engines=["pinned","released","binaryen"];
const read=path=>readFileSync(path,"utf8").trim().split("\n").map(JSON.parse);
const positive=x=>Number.isFinite(x)&&x>0;
const sum=xs=>xs.reduce((a,b)=>a+b,0);
function median(xs){
  assert.ok(xs.length&&xs.every(positive));
  return xs.toSorted((a,b)=>a-b)[Math.floor(xs.length/2)];
}
export function collect(dir){
  const node=readFileSync(resolve(dir,"node.txt"),"utf8").trim();
  const rows=[];
  for(const round of [1,2,3]) for(const engine of engines){
    const load=name=>read(resolve(dir,round+"-"+engine+"-"+name+".jsonl"));
    rows.push({round,engine,node,terminal:load("runtime"),browser:load("live-chromium"),pi:load("live-pi")});
  }
  return rows;
}
export function summarize(rows){
  assert.equal(rows.length,9);
  assert.equal(new Set(rows.map(r=>r.node)).size,1);
  const output={};
  for(const engine of engines){
    const values=[1,2,3].map(round=>{
      const r=rows.find(x=>x.engine===engine&&x.round===round);
      assert.ok(r);
      assert.equal(r.browser.length,1);
      const b=r.browser[0];
      assert.equal(b.interval,20);
      assert.deepEqual(b.frames.map(f=>f.y),[2904,0]);
      assert.ok(b.frames.every(f=>f.sum===59628255&&f.frame.count===120));
      assert.equal(b.js.length,3);
      assert.ok(b.js.every(j=>j.check===reference&&j.rounds.flat().length===8));
      assert.deepEqual(r.terminal.map(s=>s.workers),[0,4]);
      assert.ok(r.terminal.every(s=>s.samples.length===80&&s.interval===20&&s.policy==="stock"));
      assert.deepEqual(r.pi.map(s=>s.pass),[0,1,2,3]);
      const pi=median(r.pi.slice(1).map(s=>{
        const parts=[s.search,s.edit,s.verify,s.sqlite];
        assert.ok(parts.every(positive)&&s.interval===20);
        return sum(parts);
      }));
      return {idle95:r.terminal[0].p95,load95:r.terminal[1].p95,MiBs:r.terminal[1].mibPerSec,
        dom:b.frames[0].dom,down95:b.frames[0].frame.p95,up95:b.frames[1].frame.p95,
        warmJS:sum(b.js.slice(1).flatMap(j=>j.rounds.flat()))/2,pi};
    });
    output[engine]=Object.fromEntries(Object.keys(values[0]).map(k=>[k,+median(values.map(v=>v[k])).toFixed(2)]));
  }
  return output;
}
if(import.meta.main){
  const rows=process.argv[2]?collect(process.argv[2]):read(new URL("../docs/engine-trials.jsonl",import.meta.url));
  const result=summarize(rows);
  if(process.argv.includes("--raw")) for(const row of rows)console.log(JSON.stringify(row));
  else console.table(result);
}
