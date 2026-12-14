// Laboratory pass for kwemu v1 single-function Wasm modules. Only process
// instruction boundaries. Any unrecognised format discards the entire edit.
const header=Buffer.from("0061736d0100000001100260047e7e7e7e017e60037e7e7e017e02200203656e76066d656d6f727902030080800403656e76057461626c650170000003020100070501016600000a","hex");
const address=Buffer.from("21062001200642088842f0ff0f837c","hex");
const folded=Buffer.from("220642088842f0ff0f8320017c","hex");
export function compact(bytes,stats={tee:0,address:0}){
  const n=bytes.length;
  if(n<100 || bytes[71]!==10 || bytes[77]!==1 || bytes[83]!==3 || !header.every((b,i)=>bytes[i]===b)) return bytes;
  let p=72,invalid=false;
  function u(){
    let x=0;
    for(let i=0;i<35;i+=7){
      const b=bytes[p++];
      x|=(b&127)<<i;
      if(b<128) return x>>>0;
    }
    invalid=true;
    return 0;
  }
  function skip(){
    while(bytes[p++]>=128){}
  }
  if(u()!==n-77 || p!==77) return bytes;
  p=78;
  if(u()!==n-83 || p!==83) return bytes;
  p++;
  for(const type of [126,123,127]){
    u();
    if(bytes[p++]!==type) return bytes;
  }
  const out=Uint8Array.from(bytes);
  let w=p,tee=0,addr=0;
  while(p<n && !invalid){
    const start=p,op=bytes[p++];
    if(op===33 && bytes[p]<128){
      // local.set x; local.get x -> local.tee x.
      if(bytes[p+1]===32 && bytes[p+2]===bytes[p]){
        out[w++]=34; out[w++]=bytes[p];p+=3;tee++;continue;
      }
      // Keep va on the stack and read cpu after computing the masked index.
      // The final i64.add commutes. Neither operand is modified in between.
      if(bytes[p]===6 && bytes[p+1]===32 && bytes[p+2]===1 &&
          address.every((b,i)=>bytes[start+i]===b)){
        out.set(folded,w);w+=folded.length;p=start+address.length;addr++;continue;
      }
      p++;
    }else if(op<=1 || op===5 || op===11 || op===15 || op===26 || op===27 || (op>=69 && op<=196)){
      // no immediates
    }else if([2,3,4,12,13,16,18,32,33,34,65,66].includes(op)) skip();
    else if(op===14){
      const count=u();
      if(count>n-p) return bytes;
      for(let j=0;j<=count;j++) skip();
    }else if(op===17 || op===19 || (op>=40 && op<=62)){skip();skip();}
    else if(op===67) p+=4;
    else if(op===68) p+=8;
    else if(op===254){if(u()!==16) return bytes;skip();skip();}
    else if(op===252){if(u()>7) return bytes;}
    else if(op===253){
      const sub=u();
      if(sub<=11 || sub===92 || sub===93){skip();skip();}
      else if(sub===12 || sub===13) p+=16;
      else if(sub>=21 && sub<=34) p++;
      else if(sub>=84 && sub<=91){skip();skip();p++;}
      else if(sub>255) return bytes;
    }else return bytes;
    for(let j=start;j<p && j<n;j++) out[w++]=bytes[j];
  }
  if(p!==n || invalid || !tee && !addr) return bytes;
  for(const offset of [72,78]){
    let size=w-offset-5;
    for(let j=0;j<5;j++){out[offset+j]=(size&127)|(j<4?128:0);size>>>=7;}
  }
  stats.tee+=tee;stats.address+=addr;
  return out.subarray(0,w);
}
