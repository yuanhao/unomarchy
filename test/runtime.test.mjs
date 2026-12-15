import {test} from "node:test";
import assert from "node:assert/strict";
import {decodeBytes,readFonts,readWallpaper,coalesce,quietGate,commitProbe} from "../site/fast-runtime.mjs";

test("binary guest reads preserve non-text bytes, order, missing paths and size limits",async()=>{
  const all=Uint8Array.from({length:256},(_,i)=>i);
  assert.deepEqual(decodeBytes(Buffer.from(all).toString("base64")),all);
  let live=0,peak=0;
  const vm={async exec(cmd,args,opts){
    assert.equal(opts.encoding,"buffer");
    if(cmd==="bash"){
      assert.equal(opts.maxBuffer,30000000);
      return {exitCode:0,stdout:all};
    }
    assert.equal(cmd,"/usr/bin/cat");
    assert.equal(args[0],"--");
    peak=Math.max(peak,++live);
    await Promise.resolve(); live--;
    return {exitCode:args[1]==="/missing"?1:0,stdout:args[1]==="/empty"?new Uint8Array():all};
  }};
  const files=await readFonts(vm,["/foo bar","/missing","/empty","/last"]);
  assert.equal(peak,2);
  assert.deepEqual(files,{"/foo bar":all,"/missing":null,"/empty":null,"/last":all});
  assert.deepEqual(await readWallpaper(vm),all);
  assert.equal(await readWallpaper({exec:async()=>({exitCode:1,stdout:all})}),null);
});
test("quiet periods defer only background work and stop deferring at the deadline",()=>{
  let t=0,next;
  const gate=quietGate({now:()=>t,wait:(fn,delay)=>{next={fn,delay};}});
  const runs=[];
  gate.run(()=>runs.push(t));
  gate.pulse();
  gate.run(()=>runs.push(t),350);
  assert.equal(next.delay,160);
  t=120;gate.pulse();t=160;next.fn();
  assert.equal(next.delay,120);
  t=275;gate.pulse();t=280;next.fn();
  assert.equal(next.delay,70);
  t=350;next.fn();
  assert.deepEqual(runs,[0,350]);
});
test("overlapping refreshes leave one trailing update and recover from errors",async()=>{
  let resolve,count=0;
  const blocked=new Promise(done=>{resolve=done;});
  const run=coalesce(async()=>{count++;if(count===1)await blocked;if(count===3)throw Error("retry");});
  const first=run();
  await Promise.resolve();
  assert.equal(first,run());run();run();
  assert.equal(count,1);
  resolve();await first;
  assert.equal(count,2);
  await assert.rejects(run(),/retry/);
  await run();assert.equal(count,4);
});
test("diagnostic accepts only the next matching commit and keeps 60 observations",()=>{
  const probe=commitProbe();
  const e={type:"commit",conn:4,root:1};
  probe.input("c4s1",0);
  probe.event({...e,conn:1},5);probe.event({...e,type:"configure"},6);probe.event(e,2000);
  assert.equal(probe.summary(),null);
  for(let i=1;i<=70;i++){
    probe.input("c4s1",0);probe.input("c4s1",100);
    probe.event(e,100+i);probe.event(e,1200);
  }
  assert.deepEqual(probe.summary(),{count:60,median:40,p95:67});
});
