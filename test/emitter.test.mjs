import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";

const path=name=>fileURLToPath(new URL("../"+name,import.meta.url));
test("emitter benchmarks cover balanced pairs and preserve guest output",()=>{
  const results=["first","control","repeat"].map(name=>path("docs/arm-emitter-"+name+".jsonl"));
  const text=execFileSync(process.execPath,[path("tools/emitter-summary.mjs"),...results],{encoding:"utf8"});
  assert.equal(text.match(/^suite /gm).length,3);
  const known=new Map();
  for(const [index,file] of results.entries()){
    const data=readFileSync(file,"utf8").trim().split("\n").map(JSON.parse);
    for(let i=0;i<data.length;i+=2){
      const [a,b]=data.slice(i,i+2);
      assert.equal(a.name,b.name);
      assert.equal(a.round,b.round);
      assert.equal(a.variant,a.round%2?"patched":"stock");
      assert.notEqual(a.variant,b.variant);
      const result=[a.checksum,a.instructions];
      if(!known.has(a.name)) known.set(a.name,result);
      assert.deepEqual(result,known.get(a.name));
      if(index===1) assert.equal(a.bytes,b.bytes);
      else assert.ok(a.variant==="stock"?a.bytes>b.bytes:b.bytes>a.bytes);
    }
  }
});
