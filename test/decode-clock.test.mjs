import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {attachClock,clockFields} from "../tools/decode-clock.mjs";
import {heatKernel,liveHeat} from "../tools/live-heat.mjs";
import {aggregate,summarizeClock} from "../tools/decode-summary.mjs";

test("timers require the preload and use the same verified kernel at both rates",async()=>{
  for(const mode of ["clock","sparseclock"]){
    await assert.rejects(liveHeat(mode),/requires matching/);
    const bytes=await heatKernel(mode);
    assert.equal(createHash("sha256").update(bytes).digest("hex"),
      "98e9f597eed4e6e9306a920a2f2a8c84dcb64b1fb9525ddd613f0bddea993d86");
  }
});
test("clock preserves table frees and isolates calibrated timings",()=>{
  let t=0;
  const slots=[],imports={kw_host_jit_free:i=>slots.push(i)};
  const buffer=new SharedArrayBuffer(65536);
  attachClock(imports,64,()=>t)(buffer);
  const mark=imports.kw_host_jit_free;
  mark(0);
  mark(-1); t+=.1; mark(-2);
  mark(-3); t+=.0001; mark(-4);
  mark(-5); mark(1023); t+=.020; mark(-7);
  const delay=new Uint32Array(buffer,128,1)[0];
  assert(delay>=1&&delay<=127);
  assert.deepEqual(slots,[0,1023]);
  const clock=Object.fromEntries(clockFields.map((k,i)=>[k,Number(new BigUint64Array(buffer)[i])]));
  assert.equal(clock.repeatTailNs,10000);
  assert.equal(clock.resetNs,100000);
  const summary=aggregate([{cpuUs:10000,clock,ms:10}],64);
  assert.equal(summary.repeatPct,6.34);
  assert.equal(summary.rawRepeatPct,12.8);
  assert.equal(summary.resetPct,1);
  assert.throws(()=>mark(-7),/Unpaired/);
  mark(-6);
  assert.throws(()=>mark(-5),/Nested/);
});
test("clock traces contain complete, balanced interaction windows",()=>{
  for(const app of ["keys","pi"]){
    const text=readFileSync(new URL("../docs/benchmarks/decode-clock-"+app+".jsonl",import.meta.url),"utf8");
    const rows=text.trim().split("\n").map(line=>JSON.parse(line));
    const groups=summarizeClock(app,rows);
    for(const period of [64,256]){
      assert.equal(groups[period][app==="keys"?"guest":"allTasks"].actions,24);
      if(app==="keys")assert.equal(groups[period].slowestGuestQuartile.actions,6);
    }
    assert.throws(()=>summarizeClock(app,rows.slice(1)));
    rows[1].heatMode="stock";
    assert.throws(()=>summarizeClock(app,rows));
  }
});

test("host timing series reject mixed budgets and instrumented guests",async()=>{
  const {hostTier}=await import("../tools/host-tier-summary.mjs");
  for(const app of ["keys","pi"]){
    const text=readFileSync(new URL("../docs/benchmarks/host-tier-"+app+".jsonl",import.meta.url),"utf8");
    const rows=text.trim().split("\n").map(line=>JSON.parse(line));
    const result=hostTier(app,rows);
    assert.equal(result.cpuMs.values.length,4);
    assert.throws(()=>hostTier(app,rows.slice(1)));
    assert.throws(()=>hostTier(app,[{...rows[0],budget:1},...rows.slice(1)]));
    assert.throws(()=>hostTier(app,[{...rows[0],heatMode:"clock"},...rows.slice(1)]));
  }
});
