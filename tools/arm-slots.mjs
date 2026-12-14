// Dev-only experiment for the e33fa0c SMP binary. Keep the installed kernel intact.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { smpKernelFromBundle } from "../node_modules/unkernel/dist/_chunks/core.mjs";

export async function originalSmp() {
  const bundle = readFileSync(new URL("../node_modules/unkernel/dist/unkernel.wasm", import.meta.url));
  return Buffer.from(await smpKernelFromBundle(bundle));
}

const leb = n => Buffer.from(n < 128 ? [n] : [128 | (n & 127), ...leb(n >>> 7)]);
const sized = b => Buffer.concat([leb(b.length), b]);

export function narrowSlots(smp) {
  if (createHash("sha256").update(smp).digest("hex") !==
      "eb96c54d2a0bc77cf40681dd35ba35fab7f95b76a37b3678c8702f0ef27b05ea")
    throw Error("Unexpected SMP kernel");
  let p = 8;
  function read() {
    let v = 0, shift = 0;
    do { v |= (smp[p] & 127) << shift; shift += 7; } while (smp[p++] & 128);
    return v;
  }
  while (p < smp.length) {
    const id = smp[p++], sizeAt = p, len = read(), start = p, end = p + len;
    if (id !== 10) { p = end; continue; }
    read();
    // user_mode_loop, function 240 including 87 imported functions.
    for (let i = 87; i < 240; i++) { const size = read(); p += size; }
    const bodyAt = p, size = read(), body = Buffer.from(smp.subarray(p,p+size));
    const pieces = [];
    let cursor = 0;
    // Shift 21 + highest mask bit 10 = 31. Shift 29 must stay i64.
    const counts = new Map([[5,63], [13,58], [21,40]]);
    for (let i = 20180; i < body.length; i++) {
      const shift = body[i+3];
      if (!counts.has(shift) || body[i] !== 0x20) continue;
      const pattern = Buffer.from([0x20,2,0x42,shift,0x88,0x42,0xf8,15,0x83,0x20,0,0x7c,0xa7]);
      if (!body.subarray(i,i+pattern.length).equals(pattern)) continue;
      // wrap(word) >>> shift & 2040, then add wrap(base) modulo 2^32.
      pieces.push(body.subarray(cursor,i),
        Buffer.from([0x20,2,0xa7,0x41,shift,0x76,0x41,0xf8,15,0x71,0x20,0,0xa7,0x6a]));
      counts.set(shift,counts.get(shift)-1);
      cursor = i + pattern.length;
      i = cursor - 1;
    }
    if ([...counts.values()].some(Boolean)) throw Error("Register access sites changed");
    const patched = Buffer.concat([...pieces,body.subarray(cursor)]);
    const code = Buffer.concat([smp.subarray(start,bodyAt),sized(patched),smp.subarray(p+size,end)]);
    const result = Buffer.concat([smp.subarray(0,sizeAt),sized(code),smp.subarray(end)]);
    if (!WebAssembly.validate(result)) throw Error("Invalid kernel");
    return result;
  }
  throw Error("Missing code section");
}
