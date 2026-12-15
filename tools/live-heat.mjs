// Dev-only instrumentation for the e33fa0c user_mode_loop. Never touches disk images.
import {clockChanges,clockFields,stride} from "./decode-clock.mjs";
import {thresholdKernel} from "./arm-threshold.mjs";
const leb=n=>n<128?[n]:[128|(n&127),...leb(n>>>7)];
const size=b=>Buffer.concat([Buffer.from(leb(b.length)),b]);
const get=n=>[0x20,n];
const literal=n=>[0x41,...leb(n).slice(0,-1),...(n===0?[0]:signedEnd(n))];
function signedEnd(n){
  while(n>=128)n>>>=7;
  return n>=64?[n|128,0]:[n];
}
const when=(cond,yes,no=[])=>[...cond,4,0x40,...yes,...(no.length?[5,...no]:[]),11];
const fields=["decode","retained","replaced","lost","lost1k","lost32k","lost64k",
  "removedCompiled","entries","never","compiled","counting","at1k","at32k","at64k","promote",
  "empty","differentPc","remapped","gone","changed","resets","discarded","aged","decay"];
function add(key,amount=literal(1)){
  // i64 counter page in a separate shared memory per CPU, with one writer.
  const addr=literal(fields.indexOf(key)*8);
  return [...addr,...addr,0x29,0x43,1,0,...amount,0xad,0x7c,0x37,0x43,1,0];
}
function buckets(key,progress){
  return [1024,32768,65536].flatMap(n=>when([...progress,...literal(n),0x4f],add(key+n/1024+"k")));
}
function changes(mode){
  if(stride(mode))return clockChanges();
  // In ready(), local 53 = st, 60 = guest instruction count. Change only the
  // two operands used by promotion. Leave retired instruction accounting intact.
  if(mode==="charge4"){
    const max=[...get(60),...literal(4),...get(60),...literal(4),0x4b,0x1b];
    return [[0x250e8,"203c4b",2,max],[0x250f2,"203c6b",2,max]];
  }
  // At decode, 4 points to the old way, 63 carries heat preserved by the CPU.
  // st is signed-negative when compiled, zero when disabled and positive
  // while counting down. Use the actual threshold (CPU field at +9292052).
  const old=[...get(4),0xa7,0x28,2,48];
  const threshold=[...get(1),0xa7,0x28,2,...leb(9292052)];
  const lost=[...threshold,...old,0x6b];
  const st=get(53);
  // Classify old way before D.decode, following a64/tier.zig axDecode.
  const read64=offset=>[...get(4),0xa7,0x29,3,offset];
  const reason=when([...read64(0),0x42,0x7f,0x51],add("empty"),
    when([...read64(0),...get(6),0x52],add("differentPc"),
      when([...read64(16),...get(17),0x52],add("remapped"),
        when([...get(4),0xa7,0x28,2,32,0x41,0x7f,0x46],add("gone"),add("changed")))));
  const dec=[...add("decode"),...reason,...when(get(63),add("retained"),[
    ...when([...old, ...literal(0),0x48],add("removedCompiled")),
    ...when([...old,...literal(0),0x4a,...old,...threshold,0x4d,0x71],[
      ...add("replaced"),...add("lost",lost),...buckets("lost",lost)
    ])])];
  // The CPU pointer is local 1 in the decoder and local 3 in ready().
  const active=[...get(3),0xa7,0x28,2,...leb(9292052)];
  const enter=[...add("entries"),...when([...st,0x45],add("never"),
    when([...st,...literal(0),0x48],add("compiled"),[
      ...add("counting"),...when([...st,...active,0x4d],buckets("at",[...active,...st,0x6b])),
      ...when([...st,...get(60),0x4d],add("promote"))]))];
  // At victim selection local 63 holds the unsigned difference and 53
  // the threshold. Only count decay when the subtraction did not wrap.
  const decay=[...add("aged"),...when([...get(63),...get(53),0x4d],
    add("decay",[...get(63),...literal(1),0x76]))];
  return [[0x21d4c,"4101766a",0,decay],[0x21d7f,"200142909225",0,add("resets")],
    [0x21e5c,"2012a7417f360200",0,add("discarded")],[0x22001,"2004a7280230410048",0,dec],[0x24f23,"4100480d0b",0,enter]];
}
export async function heatKernel(mode){
  if(!["clock","sparseclock","stock","count","charge4","ring64","ring64count"].includes(mode))throw Error("Unsupported heat mode");
  const b=Buffer.from(await thresholdKernel(131072)); // checks SHA-256
  if(mode==="stock")return b;
  if(mode.startsWith("ring64")){
    // kw_cpu_init sets ten_mask and nursery. Preserve all 422,912 op slots.
    // The pinned implementation uses a runtime power-of-two mask in opIndex.
    function set(offset,from,to){
      const a=Buffer.from(leb(from)),z=Buffer.from(leb(to));
      if(a.length!==z.length||b[offset-1]!==0x42||!a.equals(b.subarray(offset,offset+a.length)))
        throw Error("Unexpected op layout");
      b.set(z,offset);
    }
    set(0x70cd30,131071,65535);
    set(0x70cd3b,291840,357376);
    if(mode==="ring64"){
      new WebAssembly.Module(b);
      return Uint8Array.from(b);
    }
    mode="count";
  }
  let p=8;
  function read(){
    let n=0,s=0;
    do{n|=(b[p]&127)<<s;s+=7}while(b[p++]&128);
    return n;
  }
  const parts=[b.subarray(0,8)];
  while(p<b.length){
    const id=b[p++],len=read(),start=p,end=p+len;
    let data=b.subarray(start,end);
    if((mode==="count"||stride(mode))&&id===6)parts.push(Buffer.from([5,4,1,3,1,1]));
    if((mode==="count"||stride(mode))&&id===7){
      const count=read();
      data=Buffer.concat([Buffer.from(leb(count+1)),b.subarray(p,end),size(Buffer.from("opCounts")),Buffer.from([2,1])]);
    }
    if(id===10){
      read();
      for(let f=87;f<240;f++){const n=read();p+=n}
      const prefix=b.subarray(start,p),n=read(),limit=p+n,body=[];
      for(const [at,signature,remove,code] of changes(mode)){
        if(at<p||at+remove>=limit||b.subarray(at,at+signature.length/2).toString("hex")!==signature)
          throw Error("Unexpected user_mode_loop");
        body.push(b.subarray(p,at),Buffer.from(code));p=at+remove;
      }
      body.push(b.subarray(p,limit));
      data=Buffer.concat([prefix,size(Buffer.concat(body)),b.subarray(limit,end)]);
    }
    parts.push(Buffer.from([id]),size(data));p=end;
  }
  const kernel=Buffer.concat(parts);
  new WebAssembly.Module(kernel);
  return Uint8Array.from(kernel);
}
export async function liveHeat(mode){
  if(stride(mode)&&(!globalThis.unoDecodeClock||process.env.UNO_LAB_HEAT!==mode))
    throw Error("Clock requires matching UNO_LAB_HEAT and --import ./tools/pair-worker.mjs");
  const kernel=await heatKernel(mode);
  const names=stride(mode)?clockFields:fields;
  if(!stride(mode)&&mode!=="count"&&mode!=="ring64count")return {kernel};
  const bus=new BroadcastChannel(process.env.UNO_PAIRS=crypto.randomUUID());
  const pages=new Map();
  bus.unref();
  bus.onmessage=({data})=>pages.set(data.id,new BigUint64Array(data.buffer,0,names.length));
  return {kernel,close:()=>bus.close(),snapshot(){
    if(pages.size!==4)throw Error("Need four CPU workers and --import ./tools/pair-worker.mjs");
    return Object.fromEntries(names.map((key,i)=>[key,[...pages.values()].reduce((s,a)=>s+Number(Atomics.load(a,i)),0)]));
  }};
}
export function heatDelta(before,after){
  return Object.fromEntries(Object.keys(after).map(k=>[k,after[k]-before[k]]));
}
