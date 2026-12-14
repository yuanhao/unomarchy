// Fixed private Wasm memory. No guest addresses or kernel imports.
export const capacity=4*1024*1024;
export function bulkWasm(){
  const section=(id,data)=>[id,data.length,...data];
  const copy=[0,0x41,0x80,0x80,0x80,2,0x41,0,0x20,0,0xfc,10,0,0,11];
  // scan(n), n a multiple of 16. local 1 is the offset, local 2 the zero mask.
  const scan=[1,2,127,3,64,
    32,1,253,0,0,0,65,0,253,15,253,35,253,100,34,2,4,64,
    32,1,32,2,104,106,15,11,
    32,1,65,16,106,34,1,32,0,73,13,0,11,65,127,11];
  const code=Uint8Array.from([0,97,115,109,1,0,0,0,
    ...section(1,[2,96,1,127,0,96,1,127,1,127]),
    ...section(3,[2,0,1]),...section(5,[1,0,128,1]),
    ...section(7,[3,1,109,2,0,1,99,0,0,1,115,0,1]),
    ...section(10,[2,copy.length,...copy,scan.length,...scan])]);
  const {m,c,s}=new WebAssembly.Instance(new WebAssembly.Module(code)).exports;
  const bytes=new Uint8Array(m.buffer);
  return {input:bytes.subarray(0,capacity),copy(n){check(n);c(n);return bytes.subarray(capacity,capacity+n)},
    scan(n){
      check(n);
      const aligned=n-n%16;
      const hit=aligned?s(aligned):-1;
      if(hit>=0)return hit;
      for(let i=aligned;i<n;i++)if(bytes[i]===0)return i;
      return -1;
    }};
}
function check(n){
  if(!Number.isSafeInteger(n)||n<0||n>capacity)throw RangeError("Invalid byte length");
}
export function bulkService(input,output){
  const wasm=bulkWasm(),scratch=new Uint8Array(capacity);
  return async function run(op,n,mode){
    check(n);
    if(!["native","wasm"].includes(mode)||!["scan","copy","gzip"].includes(op) || (op==="gzip"&&mode==="wasm"))
      throw Error("Unsupported operation");
    if(mode==="native" && op==="scan" && input.inPlace){
      let offset=0;
      for(const page of input.views(0,n)){
        const index=page.indexOf(0);
        if(index!==-1)return offset+index;
        offset+=page.length;
      }
      if(offset!==n)throw Error("Incomplete input");
      return -1;
    }
    const data=(mode==="wasm"?wasm.input:scratch).subarray(0,n);
    if(input.inPlace) input.readSync(0,n,data);
    else data.set(await input.read(0,n));
    if(op==="scan")return mode==="wasm"?wasm.scan(n):data.indexOf(0);
    let result=mode==="wasm"?wasm.copy(n):data;
    if(op==="gzip"){
      const stream=new Blob([data]).stream().pipeThrough(new CompressionStream("gzip"));
      result=new Uint8Array(await new Response(stream).arrayBuffer());
    }
    if(result.length>output.size)throw RangeError("Output too small");
    await output.write(0,result);
    return result.length;
  };
}
