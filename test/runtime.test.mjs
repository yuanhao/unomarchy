import {test} from "node:test";
import assert from "node:assert/strict";
import {decodeBytes,readFonts,readWallpaper,coalesce} from "../site/fast-runtime.mjs";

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
