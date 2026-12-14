import test from "node:test";
import assert from "node:assert/strict";
import {router} from "./adaptive.mjs";

const rows=n=>Array.from({length:40},(_,i)=>String(n+i));
function harness({cost=120,ping=10,work=10,remote=(_,n)=>rows(n)}={}){
  let time=0;
  const calls=[];
  const choose=router(n=>{time+=cost;return rows(n)},(op,n)=>{
    time+=work;
    calls.push(op);
    return remote(op,n);
  },()=>ping,25,()=>time);
  return {calls,choose};
}
async function routes(options,n=6){
  const {choose,calls}=harness(options);
  const modes=[];
  for(let i=0;i<n;i++){
    const {mode,result}=await choose(i);
    assert.deepEqual(result,rows(i));
    modes.push(mode);
  }
  return {calls,modes};
}
test("expensive work primes once, then uses a per-dataset cache",async()=>{
  for(let i=0;i<2;i++)assert.deepEqual((await routes({},5)).calls,["prime","cached","cached"]);
});
test("cheap work and unavailable hosts stay local",async()=>{
  for(const opt of [{cost:4},{ping:Infinity},{ping:90}])assert.deepEqual((await routes(opt)).calls,[]);
});
test("two costly cached calls cause a return to the guest",async()=>{
  assert.deepEqual((await routes({work:180})).modes,["local","local","prime","cached","cached","local"]);
});
test("rejection, malformed output and timeout fall back without retrying",async()=>{
  for(const remote of [()=>Promise.reject(Error("closed")),()=>null,()=>["short"],()=>new Promise(()=>{})]){
    const {modes,calls}=await routes({remote},4);
    assert.deepEqual(modes,["local","local","fallback","local"]);
    assert.deepEqual(calls,["prime"]);
  }
});
test("cheap queries never open a connection and a failed probe is tried once",async()=>{
  for(const cost of [4,120]){
    let probes=0,time=0;
    const choose=router(n=>{time+=cost;return rows(n)},null,()=>{
      probes++;
      throw Error("offline");
    },25,()=>time);
    for(let n=0;n<6;n++)assert.deepEqual(await choose(n),{result:rows(n),mode:"local"});
    assert.equal(probes,cost===4?0:1);
  }
});
