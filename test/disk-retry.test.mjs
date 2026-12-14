import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const worker = readFileSync("site/sw.js","utf8");
function fixture(steps) {
  const request = new Request("http://localhost/arch-next.erofs?pack=fast", {
    headers:{range:"bytes=719642624-719773695"}
  });
  const delays = [];
  let calls = 0;
  const read = runInNewContext(worker+"\n;directRange", {
    self:{addEventListener(){}},
    setTimeout(fn,ms){ delays.push(ms); fn(); },
    fetch:async req=>{
      assert.equal(req,request);
      const step = steps[calls++];
      if (step instanceof Error) throw step;
      return step;
    }
  });
  return {run:()=>read(request),delays,calls:()=>calls};
}
test("a dropped image connection and a temporary outage retry the exact range",async()=>{
  const ok = new Response("restored",{status:206});
  const f = fixture([new TypeError("Failed to fetch"),new Response(null,{status:503}),ok]);
  assert.equal(await f.run(),ok);
  assert.deepEqual(f.delays,[250,750]);
});
test("image retry stops after 2.5 seconds of scheduled delays",async()=>{
  const f = fixture(Array(4).fill(new TypeError("disconnected")));
  await assert.rejects(f.run(),/disconnected/);
  assert.equal(f.calls(),4);
  assert.deepEqual(f.delays,[250,750,1500]);
});
test("permanent errors and server-directed waits are returned immediately",async()=>{
  for (const r of [new Response(null,{status:404}),new Response(null,{status:416}),
    new Response(null,{status:503,headers:{"retry-after":"30"}})]) {
    const f = fixture([r]);
    assert.equal(await f.run(),r);
    assert.deepEqual(f.delays,[]);
  }
});
