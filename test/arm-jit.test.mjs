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

test("direct dispatch preserves every handler and the default for all byte values",async()=>{
  const { originalSmp }=await import("../tools/arm-slots.mjs");
  const { directDispatch }=await import("../tools/arm-direct.mjs");
  const stock=await originalSmp(), direct=directDispatch(stock);
  const pos=stock.indexOf(Buffer.from("220242ff0183a741016b0e59","hex"));
  assert.equal(direct.length,stock.length);
  assert.ok(direct.subarray(0,pos).equals(stock.subarray(0,pos)));
  assert.ok(direct.subarray(pos+12).equals(stock.subarray(pos+12)));
  assert.equal(direct.subarray(pos,pos+10).toString("hex"),"2202a741ff0171010e5a");
  function table(bytes,p){
    const size=bytes[p++],depths=[];
    while(depths.length<=size){
      let depth=0,shift=0;
      do {depth|=(bytes[p]&127)<<shift;shift+=7;} while(bytes[p++]&128);
      depths.push(depth);
    }
    return index=>depths[index]??depths[size];
  }
  const oldBranch=table(stock,pos+11),newBranch=table(direct,pos+9);
  for(let tag=0;tag<256;tag++) assert.equal(newBranch(tag),oldBranch((tag-1)>>>0));
  assert.throws(()=>directDispatch(direct),/Unexpected SMP/);
});
