import test from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import {Worker} from "node:worker_threads";
import {makeRows,search,fuzzy} from "./task.mjs";

test("worker only runs fixed operations and returns the same 40 results",async()=>{
  const worker=new Worker(new URL("./worker.mjs",import.meta.url));
  async function call(data){
    const reply=once(worker,"message");
    worker.postMessage(JSON.stringify(data));
    return JSON.parse((await reply)[0]);
  }
  try{
    const rows=makeRows(80);
    const base={size:80,seed:0};
    assert.equal(await call({...base,op:"cached"}),null);
    assert.equal(await call({...base,op:"script",source:"throw Error()"}),null);
    assert.equal(await call({...base,op:"send",rows:rows.slice(1)}),null);
    assert.equal(await call({...base,op:"load",rows}),true);
    for(const heavy of [true,false]){
      const expected=(heavy?fuzzy:search)(rows,0);
      assert.equal(expected.length,40);
      if(heavy)assert.equal(expected[0],"Notebook entry 13 · 1");
      assert.deepEqual(await call({...base,heavy,op:"send",rows}),expected);
      assert.deepEqual(await call({...base,heavy,op:"cached"}),expected);
    }
    rows[0].title="changed";
    assert.equal(await call({...base,op:"load",rows}),null);
    assert.deepEqual(await call({...base,op:"cached"}),search(makeRows(80),0));
  }finally{await worker.terminate()}
});

test("prime computes the first result and retains data only within the worker",async()=>{
  const base={seed:2,size:80,heavy:true};
  const rows=makeRows(80);
  async function within(prime){
    const worker=new Worker(new URL("./worker.mjs",import.meta.url));
    try{
      async function send(request){
        const reply=once(worker,"message");
        worker.postMessage(JSON.stringify(request));
        return JSON.parse((await reply)[0]);
      }
      if(prime)assert.deepEqual(await send({...base,rows,op:"prime"}),fuzzy(rows,2));
      return await send({...base,op:"cached"});
    }finally{await worker.terminate()}
  }
  assert.deepEqual(await within(true),fuzzy(rows,2));
  assert.equal(await within(false),null);
});
