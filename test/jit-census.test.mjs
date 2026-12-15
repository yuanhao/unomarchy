import test from "node:test";
import assert from "node:assert/strict";
import {census} from "../tools/jit-census.mjs";
import {tierDelta} from "../tools/runtime-tiers.mjs";

const event=(t,id,ns=10)=>[t,id,120,"a".repeat(64),ns,2].join(" ");
test("warm traces reuse setup history without counting an overlapping compile as a hit",()=>{
  const text=[event(50,1),"51 keys 1",event(90,3),event(58,2),event(120,1),"125 end 4"].join("\n");
  const {workers,out:[setup,row]}=census(text,["keys"]);
  assert.equal(workers,3);
  assert.equal(setup.total,1);
  assert.equal(row.total,3);
  assert.equal(row.race,1);
  assert.equal(row.cross,1);
  assert.equal(row.local,1);
  assert.equal(row.crossNs,10);
  assert.equal(row.crossBytes,120);
  assert.equal(row.sdk,3);
});
test("reject truncated and unexpected traces",()=>{
  for(const trace of ["","0 keys 0\n"+event(1,1),event(0,1)+"\n10 end 1","1 keys 0\n2 end 0"])
    assert.throws(()=>census(trace,["keys"]));
});
test("tier deltas include newly sampled categories",()=>{
  assert.deepEqual(tierDelta({tiers:{compiled:10},totals:{ticks:20}},
    {tiers:{compiled:15,decoded:2},totals:{ticks:30}}),
    {tiers:{compiled:5,decoded:2},totals:{ticks:10}});
});
