import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { matchResponse, rpcSession } from "../tools/snapshot-session.mjs";

test("terminal echo, replay and unrelated events cannot satisfy an RPC", () => {
  const valid = {id:"new",type:"response",command:"get_state",success:true,data:{messageCount:0}};
  const match = msg => matchResponse(JSON.stringify(msg),"new","get_state");
  assert.equal(match({type:"get_state",id:"new"}),undefined);
  assert.equal(match({...valid,id:"old"}),undefined);
  assert.equal(match({...valid,command:"other"}),undefined);
  assert.equal(matchResponse("noise","new","get_state"),undefined);
  assert.throws(()=>match({...valid,success:false}),/RPC failed/);
  assert.deepEqual(match(valid),valid);
});

test("handles split lines, prevents overlapping requests and rejects on close", async () => {
  let stream, sent;
  const output = new ReadableStream({start(c){stream=c;}});
  const request = rpcSession({output,ended:new Promise(()=>{}),async write(msg){sent=JSON.parse(msg);}},1000);
  const first=request("get_state");
  await assert.rejects(request("get_state"),/unavailable/);
  const payload = JSON.stringify({id:sent.id,type:"response",command:sent.type,success:true,data:"π"});
  const bytes=new TextEncoder().encode(JSON.stringify(sent)+"\r\n"+payload+"\r\n");
  for (const byte of bytes) stream.enqueue(Uint8Array.of(byte));
  assert.equal(await first,"π");
  const second=request("get_state");
  stream.close();
  await assert.rejects(second,/ended/);
});

test("an unanswered request times out",async()=>{
  const output=new ReadableStream();
  const request=rpcSession({output,ended:new Promise(()=>{}),async write(){}},10);
  await assert.rejects(request("get_state"),/timeout/);
});

test("six trials have complete timing and mutation checks with no snapshot payloads",()=>{
  const rows=readFileSync(new URL("../docs/app-snapshots.jsonl",import.meta.url),"utf8").trim().split("\n").map(JSON.parse);
  const phases=["cold","live","capture","memory","memory","pack","packed","packed"];
  assert.equal(rows.length,48);
  for(const [i,row] of rows.entries()){
    assert.equal(row.app,i%16<8?"pi":"python");
    assert.equal(row.phase,phases[i%8]);
    assert(row.totalMs>0);
    if(row.phase==="memory" || row.phase==="packed"){
      assert.equal(row.mutationChecked,true);
      assert.equal(row.fileChecked,true);
    }
    if(row.phase==="pack") assert(row.bytes>0 && row.bytes<1024**3);
    for(const [key,value] of Object.entries(row)){
      if(!["app","phase"].includes(key)) assert(["number","boolean"].includes(typeof value));
    }
  }
});
