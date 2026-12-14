import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { html, reference } from "../tools/v8-workload.mjs";
import { summarizeArm } from "../tools/arm-jit-summary.mjs";

test("shared page runs all four rounds with a matching checksum",()=>{
  const document={};
  runInNewContext(html.match(/<script>(.*)<\/script>/s)[1],{document,performance});
  assert.ok(document.title.startsWith("DONE"));
  const result=JSON.parse(document.title.slice(4));
  assert.equal(result.check,reference);
  assert.equal(result.rounds.length,4);
});

const pair=[1,2].map(trial=>({mode:"stock",trial,wall:10*trial,objects:3,math:1,
  jit:{compiled:3,compileMs:2,failed:0,refused:0}}));

test("summary separates launches and takes medians of per-run totals",()=>{
  const rows=[...pair,{...pair[0],objects:1,math:12},pair[1],{...pair[0],objects:13,math:1},pair[1]];
  const [cold,relaunch]=summarizeArm(rows);
  assert.equal(cold.script,13);
  assert.equal(relaunch.wall,20);
});

test("incomplete, failed, instrumented and mismatched trials cannot enter timing medians",()=>{
  assert.throws(()=>summarizeArm(pair.slice(1)));
  for(const change of [{mode:"early"},{files:[]},{tiers:{}},{jit:{...pair[1].jit,failed:1}},{math:NaN}])
    assert.throws(()=>summarizeArm([pair[0],{...pair[1],...change}]));
});
