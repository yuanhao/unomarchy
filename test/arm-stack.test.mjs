import {test} from "node:test";
import assert from "node:assert/strict";
import {compact} from "../tools/arm-stack.mjs";
const prefix=Buffer.from("0061736d0100000001100260047e7e7e7e017e60037e7e7e017e02200203656e76066d656d6f727902030080800403656e76057461626c650170000003020100070501016600000a","hex");
function size(n){
  return [128|(n&127),128|(n>>>7),128,128,0];
}
function moduleBytes(body){
  const code=[3,...size(4),126,...size(0),123,...size(0),127,...Buffer.from(body,"hex"),11];
  return Uint8Array.from([...prefix,...size(code.length+6),1,...size(code.length),...code]);
}
const env={memory:new WebAssembly.Memory({shared:true,initial:1,maximum:1}),table:new WebAssembly.Table({initial:0,element:"anyfunc"})};
const execute=b=>new WebAssembly.Instance(new WebAssembly.Module(b),{env}).exports.f;

test("fused VA address and tee agree for byte boundaries, wrapping addresses and aliases",()=>{
  // Save the masked address, then use both locals after the rewrite.
  const input=moduleBytes("200021062001200642088842f0ff0f837c21072007200685");
  const saved=input.slice(),stats={tee:0,address:0};
  const output=compact(input,stats);
  assert.deepEqual(input,saved);
  assert.deepEqual(stats,{tee:1,address:1});
  assert.equal(output.length,input.length-4);
  const a=execute(input),b=execute(output);
  for(const x of [0n,255n,256n,4095n,4096n,2n**32n-1n,2n**63n,-1n]){
    for(const y of [0n,-1n,x,2n**63n-5n]){
      const expected=BigInt.asIntN(64,(((x>>8n)&262128n)+y)^x);
      assert.equal(a(x,y,0n,0n),expected);
      assert.equal(b(x,y,0n,0n),expected);
    }
  }
});
test("patterns inside floating constants and SIMD literals are data",()=>{
  for(const literal of ["4421062006210620061a","fd0c210620062106200621062006210620061a"]){
    const original=moduleBytes(literal+"200021062006");
    const result=compact(original);
    assert.equal(result.length,original.length-2);
    assert.equal(execute(result)(42n,0n,0n,0n),42n);
  }
});
test("unsupported instructions, different headers, truncation and different registers are left alone",()=>{
  const candidate=moduleBytes("200021062006");
  const changed=candidate.slice();changed[15]=0;
  for(const input of [changed,candidate.slice(0,-1),moduleBytes("2000210620061a2300"),moduleBytes("200021062007")])
    assert.equal(compact(input),input);
});

test("local set and get across block boundaries are not combined",()=>{
  // The empty block must not be skipped when finding adjacent instructions.
  const input=moduleBytes("2000210602400b2006");
  assert.equal(compact(input),input);
  assert.equal(execute(input)(-2n,0n,0n,0n),-2n);
});

test("folding leaves high-index LEB operands and the source buffer intact",()=>{
  const source=moduleBytes("200021062006");
  const input=Buffer.from(source);
  const output=compact(input);
  assert.deepEqual(Uint8Array.from(input),source);
  assert.equal(execute(output)(-3n,0n,0n,0n),-3n);
  const wide=moduleBytes("2000218001208001");
  wide.set(size(125),84);
  assert.ok(WebAssembly.validate(wide));
  assert.equal(compact(wide),wide);
});
