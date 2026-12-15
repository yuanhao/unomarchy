import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";
const root=resolve(process.argv[2]);
const {createJitHost}=await import(pathToFileURL(resolve(root,"test/kwemu-jit-host.mjs")));
const timed=process.argv.includes("--pair");
const modules={};
for(const name of timed?["stock","charge4"]:["stats"]){
  const file=timed?name+".wasm":"zig-out/bin/kwemu-harness-jit.wasm";
  modules[name]=await WebAssembly.compile(await readFile(resolve(root,file)));
}
const cases=[["sieve","bench","2000000","3","27"],...["mem","fib","fp","sha","interp"].map(n=>[n,"kbench",n]),
  ...[6,8,11,14].map(n=>["loop"+n,"loop"+n])];
const reference=new Map();
for(let round=0;round<(timed?7:1);round++)
for(const [name,guest,...args] of round%2?cases.toReversed():cases)
for(const [variant,mod] of round%2?Object.entries(modules).reverse():Object.entries(modules)){
  const host=createJitHost();
  let memory,out="",err="";
  const env={host_now_ns:()=>Number(process.hrtime.bigint()),host_write(fd,p,n){
    const text=Buffer.from(memory.buffer,Number(p),Number(n)).toString();
    if(fd===2)err+=text;else out+=text;
  }};
  const {exports:ex}=await WebAssembly.instantiate(mod,{env,unkernel:host.imports});
  memory=ex.memory;
  host.attach(ex);
  const image=await readFile(resolve(root,"zig-out/guest/a64",guest+".elf"));
  const argv=new TextEncoder().encode([guest,...args,""].join("\0"));
  const size=image.length+argv.length,p=Number(ex.kwh_buf(BigInt(size)));
  assert.ok(p);
  const input=new Uint8Array(memory.buffer,p,size);
  input.set(image);input.set(argv,image.length);
  const start=performance.now();
  assert.equal(ex.kwh_run(BigInt(image.length),BigInt(argv.length),1),0,err);
  const ms=+(performance.now()-start).toFixed(3);
  assert.deepEqual(host.stats.errors,[]);
  assert.equal(host.stats.failures,0);
  const instructions=Number(/instret=(\d+)/.exec(err)?.[1]);
  assert.ok(instructions>0);
  const result={instructions,checksum:out.trim()};
  if(!reference.has(name))reference.set(name,result);
  assert.deepEqual(result,reference.get(name));
  if(timed){
    console.log(JSON.stringify({name,variant,round,ms,compiles:host.stats.compiles,...result}));
    continue;
  }
  const words=/\[tier\] ([0-9 ]+)/.exec(err)?.[1].trim().split(" ").map(Number);
  assert.equal(words?.length,40,err.slice(-350));
  const [never,countdown,staticTail,dynamicTail,staticExits,dynamicExits,lostReplace,lostReset,
    replaced,reset,compiles,skips,failures,shortened,evictions,frees,grows,members,cross15,cross16,...hist]=words;
  assert.equal(failures,0);
  assert.equal(compiles,host.stats.compiles);
  console.log(JSON.stringify({name,instructions,checksum:out.trim(),never,countdown,staticTail,dynamicTail,
    staticExits,dynamicExits,lostReplace,lostReset,replaced,reset,compiles,skips,shortened,evictions,frees,grows,members,cross15,cross16,hist}));
}
