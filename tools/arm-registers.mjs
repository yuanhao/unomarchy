// Laboratory variant of the pinned SMP user_mode_loop. The final Wasm
// address is i32. Only bits 8..31 of the decoded word select registers.
import { thresholdKernel } from "./arm-threshold.mjs";

function leb(n) {
  return n < 128 ? [n] : [(n & 127) | 128, ...leb(n >>> 7)];
}

export function registerExpression(shift, narrow) {
  if (![5, 13, 21].includes(shift)) throw Error("Unexpected register field");
  return Buffer.from(narrow ?
    // wrap(word), shr_u, and 2040, wrap(base), add
    [0x20,2,0xa7,0x41,shift,0x76,0x41,0xf8,15,0x71,0x20,0,0xa7,0x6a] :
    // word, shr_u, and 2040, base, add, wrap
    [0x20,2,0x42,shift,0x88,0x42,0xf8,15,0x83,0x20,0,0x7c,0xa7]);
}

export async function registerKernel() {
  const b = Buffer.from(await thresholdKernel(131072));
  const section = 43929, codeSize = 8112208, fn = 136905, size = 37866;
  const start = fn + leb(size).length;
  if (!b.subarray(section, section+4).equals(Buffer.from(leb(codeSize))) ||
      !b.subarray(fn,start).equals(Buffer.from(leb(size)))) throw Error("Kernel layout changed");
  const body = b.subarray(start, start+size);
  const sites = [];
  for (const [shift, expected] of [[5,63],[13,58],[21,40]]) {
    const pattern = registerExpression(shift,false);
    let count = 0;
    for (let i=body.indexOf(pattern); i>=0; i=body.indexOf(pattern,i+pattern.length)) {
      if (i<20377 || i>34116) throw Error("Outside ARM dispatch");
      sites.push({i,shift});
      count++;
    }
    if (count!==expected) throw Error("Register sites changed");
  }
  let cursor = 0;
  const parts = [];
  for (const {i,shift} of sites.sort((a,b)=>a.i-b.i)) {
    if (cursor>i) throw Error("Overlapping sites");
    parts.push(body.subarray(cursor,i),registerExpression(shift,true));
    cursor = i+registerExpression(shift,false).length;
  }
  const patched = Buffer.concat([...parts,body.subarray(cursor)]);
  const result = Buffer.concat([b.subarray(0,section),Buffer.from(leb(codeSize+patched.length-size)),
    b.subarray(section+4,fn),Buffer.from(leb(patched.length)),patched,b.subarray(start+size)]);
  new WebAssembly.Module(result);
  return Uint8Array.from(result);
}
