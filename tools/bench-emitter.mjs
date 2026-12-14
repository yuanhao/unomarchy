// Run only against trusted local kwemu builds of the same upstream revision.
import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";
const [stock,patched]=process.argv.slice(2).map(p=>resolve(p));
assert.ok(stock && patched && stock!==patched);
const {createJitHost}=await import(pathToFileURL(resolve(stock,"test/kwemu-jit-host.mjs")));
const variants={};
for(const [name,dir] of Object.entries({stock,patched})){
  const binary=await readFile(resolve(dir,"zig-out/bin/kwemu-harness-jit.wasm"));
  variants[name]=await WebAssembly.compile(binary);
}
const cases=[["sieve","bench","2000000","3","27"],...["mem","fib","fp","sha","interp"].map(n=>[n,"kbench",n])];
const expected=new Map();
for(let round=0;round<7;round++){
  for(const [name,guest,...args] of round%2?cases.toReversed():cases){
    const image=await readFile(resolve(stock,"zig-out/guest/a64",guest+".elf"));
    const argv=new TextEncoder().encode([guest,...args,""].join("\0"));
    for(const variant of round%2?["patched","stock"]:["stock","patched"]){
      const host=createJitHost();
      let out="",err="",memory;
      const env={host_now_ns:()=>Number(process.hrtime.bigint()),host_write(fd,p,n){
        const text=Buffer.from(memory.buffer,Number(p),Number(n)).toString();
        if(fd===2) err+=text;else out+=text;
      }};
      const {exports:ex}=await WebAssembly.instantiate(variants[variant],{env,unkernel:host.imports});
      memory=ex.memory;
      host.attach(ex);
      const n=image.length+argv.length,p=Number(ex.kwh_buf(BigInt(n)));
      assert.ok(p);
      const input=new Uint8Array(memory.buffer,p,n);
      input.set(image);input.set(argv,image.length);
      const start=performance.now();
      const status=ex.kwh_run(BigInt(image.length),BigInt(argv.length),1);
      const ms=+(performance.now()-start).toFixed(3);
      const {errors,failures,compiles,bytes,compileNs}=host.stats;
      assert.deepEqual(errors,[]);
      assert.equal(status,0,err);
      assert.ok(!failures && compiles>0 && out.trim(),err);
      const instructions=Number(/instret=(\d+)/.exec(err)?.[1]);
      assert.ok(instructions>0);
      const result={instructions,checksum:out.trim()};
      if(!expected.has(name)) expected.set(name,result);
      assert.deepEqual(result,expected.get(name));
      console.log(JSON.stringify({round,name,variant,ms,compiles,bytes,compileMs:Number(compileNs)/1e6,...result}));
    }
  }
}
