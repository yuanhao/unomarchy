import test from "node:test";
import assert from "node:assert/strict";
import { narrowSlots, originalSmp } from "../tools/arm-slots.mjs";

// Run each emitted instruction sequence as (base, unused, word) -> address.
// All inputs are i64, the Wasm linear-memory address is i32.
function address(code) {
  const wasm = Buffer.concat([
    Buffer.from("0061736d0100000001080160037e7e7e017f0302010007050101660000","hex"),
    Buffer.from([10,code.length+4,1,code.length+2,0]),code,Buffer.from([11])
  ]);
  return new WebAssembly.Instance(new WebAssembly.Module(wasm)).exports.f;
}

test("pinned kernel, safe shifts and wrapped register addresses", async () => {
  const stock = await originalSmp();
  const copy = Buffer.from(stock);
  const candidate = narrowSlots(stock);
  assert.ok(stock.equals(copy));
  assert.equal(candidate.length, stock.length + 161);
  for (const [shift,count] of [[5,63],[13,58],[21,40]]) {
    const before = Buffer.from([0x20,2,0x42,shift,0x88,0x42,0xf8,15,0x83,0x20,0,0x7c,0xa7]);
    const after = Buffer.from([0x20,2,0xa7,0x41,shift,0x76,0x41,0xf8,15,0x71,0x20,0,0xa7,0x6a]);
    const occurrences = buf => buf.toString("latin1").split(after.toString("latin1")).length - 1;
    assert.equal(occurrences(candidate)-occurrences(stock),count);
    const old = address(before), updated = address(after);
    for (let slot = 0n; slot < 256n; slot++) {
      const field = slot << BigInt(shift+3);
      for (const word of [field,field | ~(255n << BigInt(shift+3))]) {
        for (const base of [0n,0x7ffffff8n,0xfffffff8n,0x123456789abcn,-1n])
          assert.equal(updated(base,0n,word),old(base,0n,word));
      }
    }
  }
  copy[100] ^= 1;
  assert.throws(() => narrowSlots(copy), /Unexpected SMP/);
});
