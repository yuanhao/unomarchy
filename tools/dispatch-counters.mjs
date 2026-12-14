// Laboratory instrument for the e33fa0c SMP bundle only. No disk changes.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { smpKernelFromBundle } from "../node_modules/unkernel/dist/_chunks/core.mjs";

// Numeric order of H in unkernel src/a64/ops.zig. One dispatch can
// represent several ARM instructions, or a synthetic control operation.
export const handlers = `nop movi movk mov add_i adds_i logic_i ands_i addsub_r addsubs_r add_rr adds_rr logic_r ands_r logic_ror ubfm sbfm bfm extr lslv lsrv asrv rorv csel ccmp madd maddl umulh smulh udiv sdiv rev1 adc
ldr8_i ldr16_i ldr32_i ldr64_i ldr8_w ldr16_w ldr32_w ldr64_w ldr8_r ldr16_r ldr32_r ldr64_r
str8_i str16_i str32_i str64_i str8_w str16_w str32_w str64_w str8_r str16_r str32_r str64_r
ldp32 ldp64 ldp32_w ldp64_w stp32 stp64 stp32_w stp64_w ldr_v ldr_q_i ldr_q_w ldr_q_r str_q_i str_q_w str_q_r ldp_q ldp_q_w stp_q stp_q_w
bcond_x cbz_x tbz_x b_f bl_f bcond cbz tbz b bl br blr goto generic`.split(/\s+/);

const leb = n => Buffer.from(n < 128 ? [n] : [128 | (n & 127), ...leb(n >>> 7)]);
const sized = b => Buffer.concat([leb(b.length),b]);
const digest = "eb96c54d2a0bc77cf40681dd35ba35fab7f95b76a37b3678c8702f0ef27b05ea";

export async function countedKernel() {
  const bundle = readFileSync(new URL("../node_modules/unkernel/dist/unkernel.wasm",import.meta.url));
  const smp = Buffer.from(await smpKernelFromBundle(bundle));
  if (createHash("sha256").update(smp).digest("hex") !== digest)
    throw Error("Unexpected SMP kernel. Recheck dispatch and handler numbering.");
  const output = [smp.subarray(0,8)];
  let p = 8;
  function read() {
    let v=0, shift=0;
    do { v |= (smp[p] & 127) << shift; shift+=7; } while (smp[p++] & 128);
    return v;
  }
  while (p < smp.length) {
    const id=smp[p++], len=read(), end=p+len;
    let data=smp.subarray(p,end);
    if (id===6) {
      // The kernel imports memory 0. Give each CPU instance a distinct
      // counter page. Each worker returns only snapshots to the tab.
      output.push(Buffer.from([5,4,1,3,1,1]));
    }
    if (id===7) {
      const n=read();
      data=Buffer.concat([leb(n+1),smp.subarray(p,end),sized(Buffer.from("opCounts")),Buffer.from([2,1])]);
    }
    if (id===10) {
      // user_mode_loop is function 240, with 87 imported functions.
      read();
      for (let i=87;i<240;i++) { const size=read(); p+=size; }
      const start=p, size=read(), body=smp.subarray(p,p+size);
      // runOps stores the raw decoded word in local 2. Immediately
      // before subtracting 1 for br_table, increment counts[word & 255].
      const signature=Buffer.from("220242ff0183a741016b0e595701020304","hex");
      const index=body.indexOf(signature);
      if (index!==20186 || index!==body.lastIndexOf(signature)) throw Error("Dispatch moved: "+index);
      const at=index+7;
      const addr=[0x20,2,0xa7,0x41,0xff,1,0x71,0x41,3,0x74];
      const increment=Buffer.from([...addr,...addr,0x29,0x43,1,0,0x42,1,0x7c,0x37,0x43,1,0]);
      const patched=Buffer.concat([body.subarray(0,at),increment,body.subarray(at)]);
      data=Buffer.concat([smp.subarray(end-len,start),sized(patched),smp.subarray(p+size,end)]);
    }
    output.push(Buffer.from([id]),sized(data));
    p=end;
  }
  const bytes=Buffer.concat(output);
  new WebAssembly.Module(bytes);
  return bytes;
}

export function countedWorker(src, channel) {
  if (!/^[a-f0-9]{32}$/.test(channel)) throw Error("Invalid channel");
  const hooks = ["M.attach(I)","this.jit.attach(d)"];
  const publish = name =>
    "((mem)=>{const bus=new BroadcastChannel(`"+channel+"`),id=crypto.randomUUID();"+
    "bus.onmessage=({data})=>{if(typeof data===`string`)bus.postMessage([data,id,Array.from(new BigUint64Array(mem.buffer,0,256),Number)])}})("+name+".opCounts)";
  if (!src.includes('new URL("./unkernel.wasm"') || src.split(hooks[0]).length!==3 || src.split(hooks[1]).length!==2) throw Error("Worker hooks changed");
  return src.replaceAll(hooks[0],hooks[0]+","+publish("I")).replace(hooks[1],hooks[1]+","+publish("d"))
    .replace('new URL("./unkernel.wasm"', 'new URL("./scroll-counted.wasm"');
}
