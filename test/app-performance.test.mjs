import {readFileSync} from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import {summarizeApps,summarizeFamilies} from "../tools/app-summary.mjs";
import {handlers} from "../tools/dispatch-counters.mjs";

const rows=name=>readFileSync(new URL("../docs/"+name+".jsonl",import.meta.url),"utf8").trim().split(/\r?\n/).map(line=>JSON.parse(line));

test("family measurements include both policies and balanced order",()=>{
  const data=rows("arm-family");
  const summary=summarizeFamilies(data);
  assert.equal(summary.length,12);
  assert.equal(summary.find(r=>r.op==="vectorAdd").interpreter,50.562);
  assert.throws(()=>summarizeFamilies(data.slice(1)));
  data[0].groups=0;
  assert.throws(()=>summarizeFamilies(data));
});

test("app comparison rejects mixed modes and changes to pair order",()=>{
  const data=rows("app-times");
  const summary=summarizeApps(data);
  assert.equal(summary.length,9);
  assert.ok(summary.every(r=>r.wins>=0&&r.wins<=4));
  assert.throws(()=>summarizeApps(data.slice(1)));
  for(const change of [{mode:"counts"},{name:"other"},{cost:"late"},{ms:0},{reverse:true}])
    assert.throws(()=>summarizeApps([{...data[0],...change},...data.slice(1)]));
});

test("the two diagnostic runs cover every timed task and all handlers",()=>{
  const names=summarizeApps(rows("app-times")).map(r=>r.name);
  const counts=rows("app-counts"), profiles=rows("app-profile");
  for(const data of [counts,profiles]) assert.deepEqual(data.map(r=>r.name),names);
  for(const r of counts){
    assert.equal(r.mode,"counts");
    assert.deepEqual(Object.keys(r.ops),handlers);
    assert.ok(Object.values(r.ops).every(v=>Number.isSafeInteger(v)&&v>=0));
    const loads=r.ops.ldr8_i+r.ops.ldr16_i+r.ops.ldr32_i+r.ops.ldr64_i;
    assert.ok(r.slowLoads>=0&&r.slowLoads<=loads);
  }
  for(const r of profiles){
    assert.equal(r.mode,"profile");
    assert.ok(r.totals.user>0);
    assert.equal(Object.values(r.tiers).reduce((a,b)=>a+b,0),r.totals.user);
  }
});
