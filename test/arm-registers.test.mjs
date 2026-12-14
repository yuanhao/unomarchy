import test from "node:test";
import assert from "node:assert/strict";
import { registerExpression, registerKernel } from "../tools/arm-registers.mjs";
import { thresholdKernel } from "../tools/arm-threshold.mjs";

import { readFileSync } from "node:fs";
import { compareRegisters, compareThresholds } from "../tools/arm-comparison.mjs";
import { handlers } from "../tools/dispatch-counters.mjs";

const rows = name => readFileSync(new URL("../docs/arm-" + name + ".jsonl", import.meta.url),
  "utf8").trim().split("\n").map(JSON.parse);

// Exercise the exact Wasm sequences inside tiny (i64,i64,i64) -> i32 functions.
function evaluator(expr) {
  const body = [0, ...expr, 11];
  const bytes = Uint8Array.from([
    0,97,115,109,1,0,0,0,
    1,8,1,96,3,126,126,126,1,127,
    3,2,1,0,
    7,5,1,1,102,0,0,
    10,body.length+2,1,body.length,...body
  ]);
  return new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports.f;
}

test("all register fields preserve guest high bits and wrap addresses identically", () => {
  for (const shift of [5,13,21]) {
    const original = evaluator(registerExpression(shift,false));
    const narrow = evaluator(registerExpression(shift,true));
    const offset = BigInt(shift+3);
    for (const base of [0n, 4096n, 0xfffffff8n, 0xabcdef98fffffc00n, -1n]) {
      for (const noise of [0n, -1n, 0xa5a5a5a55a5a5a5an]) {
        for (let index=0n; index<256n; index++) {
          const word = (noise & ~(255n << offset)) | (index << offset);
          const expected = Number(BigInt.asIntN(32, base+index*8n));
          assert.equal(original(base,0n,word), expected);
          assert.equal(narrow(base,0n,word), expected);
        }
      }
    }
  }
  assert.throws(() => registerExpression(29,true));
});

test("narrowing is limited to 161 register operands in the pinned module", async () => {
  const stock = await thresholdKernel(131072);
  const variant = await registerKernel();
  assert(WebAssembly.validate(variant));
  assert.equal(variant.length, stock.length + 161);
  assert.deepEqual(variant.subarray(0,43929), stock.subarray(0,43929));
  assert.deepEqual(variant.subarray(43933,136905), stock.subarray(43933,136905));
  const end = 136908 + 37866;
  assert.deepEqual(variant.subarray(end+161), stock.subarray(end));
});

test("comparison keeps complete register trials separate from the threshold experiments", () => {
  for (const kind of ["apps","agents"]) {
    const data = rows("registers-" + kind);
    const summary = compareRegisters(data,kind);
    assert.equal(summary.length, kind==="apps" ? 9 : 5);
    assert.throws(() => compareThresholds(data,kind));
    assert.throws(() => compareRegisters(data.slice(1),kind));
    for (const change of [{registers:true},{busy:101},{threshold:524288},{ms:0},{mode:"counts"}])
      assert.throws(() => compareRegisters([{...data[0],...change},...data.slice(1)],kind));
    for (const r of summary) {
      assert(r.reverseStockCpuMs>0 && r.reverseNarrowCpuMs>0);
    }
  }
});

test("agent profiles cover all handlers and keep vector matches within generic", () => {
  const counts=rows("agent-counts");
  assert.deepEqual(counts.map(r=>r.name),["yoyo","codex","pi","claude","opencode"]);
  for (const r of counts) {
    assert.deepEqual(Object.keys(r.ops),handlers);
    assert(Object.values(r.ops).every(n=>Number.isSafeInteger(n) && n>=0));
    assert(r.vectorAddSub>=0 && r.vectorAddSub<=r.ops.generic);
    assert(r.slowLoads<=r.ops.ldr8_i+r.ops.ldr16_i+r.ops.ldr32_i+r.ops.ldr64_i);
  }
  assert.throws(()=>compareRegisters([...counts,...counts,...counts,...counts],"agents"));
});

test("interpreter trial contains four complete VMs in balanced order", () => {
  const data = rows("registers-family");
  assert.equal(data.length,192);
  data.forEach((r,i)=>{
    assert.equal(r.registers,i>=48 && i<144);
    assert(!r.jit && !r.vector && r.ns>0);
    assert.equal(r.groups,8000096);
    assert.equal(r.op,data[i%48].op);
    assert.equal(r.trial,Math.floor(i/12)%4);
  });
});

test("the extra forward pair has both CPU and wall times for the same nine workloads", () => {
  const data = rows("registers-cpu");
  assert.equal(data.length,18);
  const names = rows("registers-apps").slice(0,9).map(r=>r.name);
  data.forEach((r,i)=>{
    assert.equal(r.name,names[i%9]);
    assert.equal(r.registers ?? false,i>=9);
    assert.equal(r.mode,"time");
    assert(!r.reverse && !r.vector && r.cpuMs>0 && r.ms>0);
  });
});
