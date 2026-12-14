import {test} from "node:test";
import assert from "node:assert/strict";
import {gunzipSync} from "node:zlib";
import {bulkService,bulkWasm,capacity} from "../tools/bulk-lab.mjs";
import {installWasiGzip} from "../tools/wasi-lab.mjs";
import {readFileSync} from "node:fs";

test("SIMD scan and bulk copy handle every tail, offset and capacity",()=>{
  const w=bulkWasm();
  w.input.fill(3);
  for(const n of [...Array(66).keys(),capacity]){
    assert.equal(w.scan(n),-1);
    for(const i of [0,1,7,15,16,31,n-1]){
      if(i<0||i>=n)continue;
      w.input[i]=0;assert.equal(w.scan(n),i);
      assert.deepEqual(w.copy(n),w.input.subarray(0,n));w.input[i]=3;
    }
  }
  for(const n of [-1,0.5,capacity+1,NaN])assert.throws(()=>w.copy(n));
});
test("fragmented pages, asynchronous input, exact bounds and gzip integrity",async()=>{
  const data=Uint8Array.of(42,21,5,0,9);
  let result;
  const input={inPlace:true,views:()=>[data.slice(0,2),data.slice(2)],read:async()=>data};
  const output={size:128,write:async(_,bytes)=>{result=bytes.slice()}};
  const run=bulkService(input,output);
  assert.equal(await run("scan",5,"native"),3);
  input.inPlace=false;
  assert.equal(await run("scan",5,"wasm"),3);
  await run("gzip",5,"native");
  assert.deepEqual(new Uint8Array(gunzipSync(result)),data);
  output.size=4;
  await assert.rejects(run("copy",5,"wasm"),/small/);
  await assert.rejects(run("exec",5,"native"),/Unsupported/);
});
test("invalid WASI and failed guest self-test leave no active service",async()=>{
  let started=0,closed=0;
  const serve=()=>{started++;return {close(){closed++}}};
  const vm={exec:async()=>({exitCode:1})};
  await assert.rejects(installWasiGzip(vm,serve,new Uint8Array()),/Invalid/);
  await assert.rejects(installWasiGzip(vm,serve,Uint8Array.of(0,97,115,109,1,0,0,0)),/self-test/);
  assert.equal(started,1);
  assert.equal(closed,1);
});
test("recorded paired runs have matching output and complete rounds",()=>{
  const rows=readFileSync(new URL("../docs/bulk-runs.jsonl",import.meta.url),"utf8").trim().split("\n").map(JSON.parse);
  for(const row of rows){
    assert.equal(row.bulk.length,336);
    assert.equal(row.files.length,40);
    assert.equal(row.wasi.length,70);
    for(const name of ["logs","random","mem","fib","interp","fp","sha"]){
      const samples=row.wasi.filter(x=>x.name===name);
      assert.equal(new Set(samples.map(x=>x.value)).size,1);
      assert.equal(new Set(samples.map(x=>x.mode+x.turn)).size,10);
    }
  }
  assert.equal(rows.length,2);
});
