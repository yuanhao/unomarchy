import { vectorMatch } from "./arm-vector.mjs";
import { workerTiming } from "./scroll-timing.mjs";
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

// Slots 128..217 record calls to slow load helpers by original handler.
export const counterNames = Array.from({length:256},(_,i) =>
  i < handlers.length ? handlers[i] : handlers[i-128] ? "slow_"+handlers[i-128] : null);

const leb = n => Buffer.from(n < 128 ? [n] : [128 | (n & 127), ...leb(n >>> 7)]);
const sized = b => Buffer.concat([leb(b.length),b]);
const digest = "eb96c54d2a0bc77cf40681dd35ba35fab7f95b76a37b3678c8702f0ef27b05ea";

export async function countedKernel({ pairs = false, vector = false } = {}) {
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
      const pages = pairs ? 2 : 1;
      output.push(Buffer.from([5,4,1,3,pages,pages]));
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
      // Each immediate-offset scalar load branches past ldSlow on a
      // readFast hit. On a miss local 2 still holds the decoded word.
      // Count by that word instead of assuming compiler case order.
      // First word stores the previous handler shifted by 10. A row is
      // 128 counters wide. These are dispatch neighbours, including
      // transitions across block boundaries. One initial edge per CPU.
      const prev = [0x41,0,0x28,0x42,1,0];
      const edge = [...prev,...addr,0x6a];
      const pairIncrement = Buffer.from([...edge,...edge,0x29,0x43,1,8,
        0x42,1,0x7c,0x37,0x43,1,8,0x41,0,...addr,0x41,7,0x74,0x36,0x42,1,0]);
      const pieces=[body.subarray(0,at),pairs ? pairIncrement : increment];
      if(vector){
        if(pairs) throw Error("Vector counts require single dispatch mode");
        // Generic ops encode the original A64 word in bits 63:32 of local 2.
        // Slot 256 counts exactly the forms accelerated by arm-vector.mjs.
        const address=[0x41,0x80,0x10];
        pieces.push(Buffer.from([0x20,2,0xa7,0x41,0xff,1,0x71,0x41,handlers.indexOf("generic")|128,0,
          0x46,0x04,0x40,0x20,2,0x42,32,0x88,0xa7,
          ...vectorMatch(),0x04,0x40,
          ...address,...address,...increment.subarray(2*addr.length),0x0b,0x0b]));
      }
      let cursor=at;
      const slowAddr=[...addr,0x41,0x80,0x08,0x6a]; // byte offset +1024
      for (const [i,call] of (pairs ? [] : [25176,25256,25336,25416]).entries()) {
        const pattern=Buffer.from([0x20,3,0x20,1,0x10,0xa7+i,0x85,1]);
        if (!body.subarray(call-4,call+4).equals(pattern)) throw Error("Load helper moved");
        pieces.push(body.subarray(cursor,call),Buffer.from([...slowAddr,...slowAddr,...increment.subarray(2*addr.length)]));
        cursor=call;
      }
      const patched=Buffer.concat([...pieces,body.subarray(cursor)]);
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
  // The secondary CPU script is itself nested in a JS string. Keep
  // the injected expression on one line and free of quotes and escapes.
  const fn=workerTiming.toString().replace(/\s+/g," ").replaceAll('"',"`");
  const publish = name => "("+fn+")(new BroadcastChannel(`"+channel+"`),crypto.randomUUID(),"+name+".opCounts)";
  if (!src.includes('new URL("./unkernel.wasm"') || src.split(hooks[0]).length!==3 || src.split(hooks[1]).length!==2) throw Error("Worker hooks changed");
  return src.replaceAll(hooks[0],hooks[0]+","+publish("I")).replace(hooks[1],hooks[1]+","+publish("d"))
    .replace('new URL("./unkernel.wasm"', 'new URL("./scroll-counted.wasm"');
}
