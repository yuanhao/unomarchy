import {createKernel,nodeFs} from "unkernel/node";
import {resolve} from "node:path";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
const dir=resolve(process.argv[2]);
const module=new WebAssembly.Module(readFileSync(resolve(dir,"tokenizer.wasm")));
assert.deepEqual(WebAssembly.Module.imports(module),[]);
const e=new WebAssembly.Instance(module).exports;
function direct(s){
  const p=e.reserve(s.length);
  const a=new Uint16Array(e.memory.buffer,p,s.length);
  for(let i=0;i<s.length;i++)a[i]=s.charCodeAt(i);
  return BigInt.asUintN(64,e.tokenize());
}
assert.equal(direct("<b>Hi</b>")>>32n,5n);
assert.equal(direct("A&amp;B"),direct("A&B"));
assert.notEqual(direct("A"),direct("B"));
const vm=await createKernel({worker:true,cpus:4,shm:true,memoryMiB:1536,distro:resolve("arch-next.erofs"),
  mounts:{"/mnt/lab":{fs:nodeFs(resolve(dir,"inputs")),readOnly:true}}});
try{
  for(const name of ["github","wiki","react","youtube"]){
    const data=readFileSync(resolve(dir,"inputs",name+".html"));
    const text=data.toString("utf8");
    const reference=direct(text);
    const wasmUs=[];
    for(let i=0;i<5;i++){
      const start=performance.now();
      const actual=direct(text);
      wasmUs.push(Math.round(1000*(performance.now()-start)));
      assert.equal(actual,reference);
    }
    const r=await vm.exec("bash",["-ec","cd /mnt/lab; ./tokenizer "+name+".html"],{signal:AbortSignal.timeout(120000)});
    if(r.exitCode!==0)throw Error(String(r.stderr).slice(-200));
    const [checksum,times]=String(r.stdout).trim().split(/ (.+)/);
    assert.equal(BigInt(checksum),reference);
    const armUs=JSON.parse(times);
    const median=a=>a.toSorted((x,y)=>x-y)[2];
    console.log(JSON.stringify({name,bytes:data.length,sha256:createHash("sha256").update(data).digest("hex"),
      tokens:Number(reference>>32n),checksum,wasmUs,armUs,speedup:+(median(armUs)/median(wasmUs)).toFixed(2)}));
  }
}finally{await vm.stop()}
