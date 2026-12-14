import {test} from "node:test";
import assert from "node:assert/strict";
import {installWasiSearch} from "../tools/wasi-lab.mjs";
import {readTrials,summarize} from "../tools/hybrid-summary.mjs";
test("reject invalid search module and unsuccessful guest self-test",async()=>{
  let called=0;
  const vm={exec(){called++;return {exitCode:1}}};
  await assert.rejects(installWasiSearch(vm,new Uint8Array()),/Invalid/);
  await assert.rejects(installWasiSearch(vm,Uint8Array.of(0,97,115,109,1,0,0,0)),/self-test/);
  assert.equal(called,1);
});
test("paired live Pi trials exclude warm-up and reject missing or duplicate modes",()=>{
  for(const name of ["mixed","wasi","dual","decode"]){
    const rows=readTrials(name);
    assert.equal(rows[0].mode,name==="decode"?"mixed":"stock");
    assert.equal(rows[10].mode,name==="decode"?"dual":name);
    const result=summarize(rows,name);
    const altered=structuredClone(rows);
    altered[0].workflow=1e6;
    assert.deepEqual(summarize(altered,name),result);
    altered[1].mode=altered[0].mode;
    assert.throws(()=>summarize(altered,name));
    assert.throws(()=>summarize(rows.slice(1),name));
  }
});

test("upstream harness samples agree on checked output and guest instruction counts",async()=>{
  const {readFileSync}=await import("node:fs");
  const baseline=new Map();
  for(const name of ["main1","main2","chain1","chain2"]){
    const rows=readFileSync(new URL("../docs/upstream-"+name+".jsonl",import.meta.url),"utf8").trim().split("\n").map(JSON.parse);
    assert.equal(rows.length,84);
    assert.equal(new Set(rows.map(r=>[r.round,r.name,r.variant].join("/"))).size,84);
    for(const r of rows){
      const result=[r.checksum,r.instructions];
      if(!baseline.has(r.name))baseline.set(r.name,result);
      assert.deepEqual(result,baseline.get(r.name));
      assert.ok(r.compiles>0 && r.ms>0);
    }
  }
  assert.equal(baseline.size,6);
});
