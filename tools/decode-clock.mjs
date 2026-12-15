// Dev-only. The pinned CPU's kw_host_jit_free takes a small table index.
// Negative markers occur only in this instrumented kernel. No guest addresses
// leave the worker. Use an independent random countdown per CPU.
export const clockFields=["other","ns","tailNs","repeat","repeatNs","repeatTailNs",
  "controls","controlNs","controlTailNs","resets","resetNs"];
export const stride=mode=>mode==="clock"?64:mode==="sparseclock"?256:0;
export function clockChanges(){
  const marker=n=>[0x41,128-n,0x10,85]; // call kw_host_jit_free(-n)
  const addr=[0x41,0x80,1]; // offset 128 in the private counter page
  const load=[...addr,0x28,0x42,1,0];
  const sampled=body=>[...load,0x45,4,0x40,...body,11];
  const read64=n=>[0x20,4,0xa7,0x29,3,n];
  const gone=[...read64(0),0x20,6,0x51,...read64(16),0x20,17,0x51,0x71,
    0x20,4,0xa7,0x28,2,32,0x41,127,0x46,0x71];
  return [
    [0x21d7f,"200142909225",0,marker(1)],
    [0x21fcb,"370388010b",4,[0x37,3,136,1,...marker(2)]],
    [0x22001,"2004a7280230410048",0,sampled([
      ...marker(3),...marker(4),...gone,4,0x40,...marker(5),5,...marker(6),11])],
    [0x24240,"2004a72013370308",0,[...sampled(marker(7)),...addr,...load,0x41,1,0x6b,0x36,0x42,1,0]]
  ];
}
export function attachClock(imports,period,now=()=>performance.now()){
  const free=imports.kw_host_jit_free;
  if(typeof free!=="function"||![64,256].includes(period))throw Error("Unexpected clock configuration");
  let values,remaining,start,kind;
  const endMarkers=[-7,-7,-4,-2];
  function mark(slot){
    if(slot>=0)return free(slot);
    if(slot===-7||slot===-4||slot===-2){
      const ns=Math.round((now()-start)*1e6);
      if(slot!==endMarkers[kind])throw Error("Unpaired clock marker");
      const i=kind*3;
      Atomics.add(values,i,1n);
      Atomics.add(values,i+1,BigInt(ns));
      if(kind!==3&&ns>10000)Atomics.add(values,i+2,BigInt(ns-10000));
      if(slot===-7)remaining[0]=1+Math.floor(Math.random()*(2*period-1));
      kind=undefined;
      return;
    }
    if(kind!==undefined)throw Error("Nested clock marker");
    kind=slot===-1?3:slot===-3?2:slot===-5?1:slot===-6?0:undefined;
    if(kind===undefined)throw Error("Unknown clock marker");
    start=now();
  }
  imports.kw_host_jit_free=mark;
  return buffer=>{
    values=new BigUint64Array(buffer,0,clockFields.length);
    remaining=new Uint32Array(buffer,128,1);
  };
}
