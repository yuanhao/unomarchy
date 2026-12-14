// Fixed local test only. No guest or network input is accepted.
import assert from "node:assert/strict";
import {getQuickJS} from "quickjs-emscripten";
import {makeRows,fuzzy} from "../task.mjs";
const start=performance.now();
const engine=await getQuickJS();
const initMs=performance.now()-start;
function isolated(fn){
  const runtime=engine.newRuntime();
  runtime.setMemoryLimit(48*1024*1024);
  runtime.setMaxStackSize(512*1024);
  let stop=Infinity;
  runtime.setInterruptHandler(()=>performance.now()>stop);
  const ctx=runtime.newContext();
  try{
    fn((code,ms=3000)=>{
      stop=performance.now()+ms;
      const result=ctx.evalCode(code);
      if(result.error){
        try{throw Error(ctx.dump(result.error).message)}finally{result.error.dispose()}
      }
      try{return ctx.dump(result.value)}finally{result.value.dispose()}
    });
  }finally{ctx.dispose();runtime.dispose()}
}
isolated(evaluate=>{
  assert.equal(evaluate("typeof window+typeof document+typeof fetch+typeof process+typeof require+typeof WebSocket"),
    "undefined".repeat(6));
  evaluate("globalThis.localMarker=42");
  assert.throws(()=>evaluate("while(true){}",20),/interrupt/i);
});
isolated(evaluate=>assert.equal(evaluate("typeof localMarker"),"undefined"));
for(const size of [80,4000,16000])isolated(evaluate=>{
  const rows=makeRows(size);
  const setup=performance.now();
  evaluate(fuzzy.toString()+";const rows="+JSON.stringify(rows)+";");
  const preloadMs=performance.now()-setup;
  const samples=[];
  for(let seed=0;seed<=6;seed++){
    const t=performance.now();
    const found=JSON.parse(evaluate("JSON.stringify(fuzzy(rows,"+seed+"))"));
    if(seed)samples.push(performance.now()-t);
    assert.deepEqual(found,fuzzy(rows,seed));
  }
  console.log(JSON.stringify({size,initMs,preloadMs,samples}));
});
