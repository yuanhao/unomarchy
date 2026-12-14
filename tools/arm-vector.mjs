// Laboratory fast path for e33fa0c A64 simd_arith.threeSame.
// Keep the original body for scalar, narrow, saturating and all other forms.
import { thresholdKernel } from "./arm-threshold.mjs";

function leb(n, signed = false) {
  if (!signed && n < 0) throw Error("Negative unsigned LEB");
  const bytes = [];
  for (;;) {
    const low = n & 127;
    n >>= 7;
    const end = signed ? n === (low & 64 ? -1 : 0) : n === 0;
    bytes.push(end ? low : low | 128);
    if (end) return bytes;
  }
}
const constant = n => [0x41, ...leb(n, true)];
const get = index => [0x20, index];

// Parameters are a pointer to St, the instruction, and the scalar flag.
// St.r is the first 64-bit pointer. Regs.v is at byte 288, 16 bytes per Q.
// Use scratch local 12 only inside the taken path, which always returns.
function address(shift) {
  return [...get(12), ...get(1), ...constant(shift), 0x76, ...constant(31),
    0x71, ...constant(4), 0x74, 0x6a];
}
function load(shift) {
  return [...address(shift), 0xfd, 0, 4, ...leb(288)];
}

// Shared by the fast path and diagnostic counter. Consume one i32 ARM word
// and produce an i32 boolean. Ignore U, size and the register fields.
export function vectorMatch() {
  return [...constant(0xdf20fc00), 0x71, ...constant(0x4e208400), 0x46];
}

export function vectorPrefix() {
  const code = [
    // Only 128-bit vector integer ADD/SUB. Ignore U, size and registers.
    ...get(1), ...vectorMatch(),
    ...get(2), 0x45, 0x71, 0x04, 0x40,
    ...get(0), 0xa7, 0x29, 3, 0, 0xa7, 0x21, 12
  ];
  for (const [size, add] of [0x6e, 0x8e, 0xae, 0xce].entries()) {
    for (const sub of [0, 1]) {
      code.push(...get(1), ...constant(0x20c00000), 0x71,
        ...constant((size << 22) | (sub << 29)), 0x46, 0x04, 0x40,
        ...address(0), ...load(5), ...load(16),
        0xfd, ...leb(add + sub * 3), 0xfd, 11, 4, ...leb(288),
        ...constant(0), 0x0f, 0x0b); // return Exit.next
    }
  }
  return Buffer.from([...code, 0x0b]);
}

export async function vectorKernel() {
  // The byte-identical control also enforces the SMP SHA-256 pin.
  const b = Buffer.from(await thresholdKernel(131072));
  const codeSize = 8112208, bodySize = 4980;
  const section = 43929, fn = 7492395, insert = 7492402;
  if (!b.subarray(section, section + 4).equals(Buffer.from(leb(codeSize))) ||
      !b.subarray(fn, insert).equals(Buffer.from([...leb(bodySize), 2, 9, 0x7e, 15, 0x7f])))
    throw Error("Unexpected threeSame layout");
  const prefix = vectorPrefix();
  const result = Buffer.concat([b.subarray(0, section), Buffer.from(leb(codeSize + prefix.length)),
    b.subarray(section + 4, fn), Buffer.from(leb(bodySize + prefix.length)),
    b.subarray(fn + 2, insert), prefix, b.subarray(insert)]);
  new WebAssembly.Module(result);
  return Uint8Array.from(result);
}
