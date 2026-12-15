import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {heatKernel,heatDelta} from "../tools/live-heat.mjs";
import {summarizeHeat} from "../tools/live-heat-summary.mjs";

const hash=b=>createHash("sha256").update(b).digest("hex");
test("kernel variants use the pinned SMP build, profiling never enters timing builds",async()=>{
  for(const [mode,digest] of Object.entries({
    stock:"eb96c54d2a0bc77cf40681dd35ba35fab7f95b76a37b3678c8702f0ef27b05ea",
    count:"c86262d4abcbde463c916ad860bd5e0f7071b54c8c081fe983bc6294a280cbe7",
    charge4:"024970174571fd969f9c0bce78528d24ac20afd4365f4f80dcc99be2b7915ba2",
    ring64:"771e054341ef66f5021233b6b7ec99d0d1c269129319e0ecc0915ddf69475917",
    ring64count:"305f2e80deb022e2ccec8738813aadff2bad6d5b4333fc8194bf1a5e940ff2e1"
  })){
    const bytes=await heatKernel(mode);
    assert.equal(hash(bytes),digest);
    const exports=WebAssembly.Module.exports(new WebAssembly.Module(bytes));
    assert.equal(exports.some(e=>e.name==="opCounts"),mode.endsWith("count"));
  }
  await assert.rejects(heatKernel("other"),/Unsupported/);
});
test("kernel memory rebalance preserves capacity and ring power of two",async()=>{
  for(const mode of ["stock","ring64"]){
    const b=await heatKernel(mode);
    const read=p=>(b[p]&127)+((b[p+1]&127)<<7)+(b[p+2]<<14);
    const ring=read(0x70cd30)+1,nursery=read(0x70cd3b);
    assert.equal(ring+nursery,422912);
    assert.equal(ring,mode==="stock"?131072:65536);
  }
});
test("delta uses the current phase only",()=>{
  assert.deepEqual(heatDelta({aged:3,gone:80},{aged:4,gone:100}),{aged:1,gone:20});
});
test("summary rejects missing samples, mixed runs and inconsistent counter totals",()=>{
  for(const app of ["keys","pi"])for(const candidate of ["charge4","ring64"]){
    const read=()=>readFileSync(new URL("../docs/benchmarks/live-heat-"+candidate+"-"+app+".jsonl",import.meta.url),"utf8")
      .trim().split("\n").map(line=>JSON.parse(line));
    const rows=read();
    const run=data=>summarizeHeat(app,data,candidate);
    assert.equal(run(rows).timings.length,4);
    assert.throws(()=>run(rows.slice(1)));
    const wrong=read();
    wrong[1].heatMode="test";
    assert.throws(()=>run(wrong));
    rows.at(-1).counters.gone+=1e8;
    assert.throws(()=>run(rows));
  }
});
