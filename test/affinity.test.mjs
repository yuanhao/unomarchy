import test from "node:test";
import assert from "node:assert/strict";
import {launchPrefix,runtimeDelta} from "../tools/affinity.mjs";

test("the experiment leaves the default command alone and accepts only known masks",()=>{
  assert.equal(launchPrefix(),"");
  assert.equal(launchPrefix("all"),"");
  assert.equal(launchPrefix("0-1"),"taskset -c 0-1 ");
  for(const mask of ["","0","0-4","all;exit"])assert.throws(()=>launchPrefix(mask));
});

test("capture compilation deltas and reject translation errors",()=>{
  const base={failed:0,refused:0,compiled:10,compileMs:3};
  const jit={...base,compiled:13,compileMs:4.7};
  const vm={stats:()=>({jit})};
  assert.deepEqual(runtimeDelta(vm,base),{compiled:3,compileMs:2});
  for(const k of ["failed","refused"]){
    jit[k]++;
    assert.throws(()=>runtimeDelta(vm,base));
    jit[k]--;
  }
});
