// Dev-only equivalents of unkernel's -Dkwemu-jit-threshold for e33fa0c.
// All values have the same signed LEB128 length. Preserve every code offset.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { smpKernelFromBundle } from "../node_modules/unkernel/dist/_chunks/core.mjs";

export function withThreshold(original, threshold) {
  if (![32768, 65536, 131072, 262144, 524288].includes(threshold))
    throw Error("Unsupported ARM64 JIT threshold");
  if (createHash("sha256").update(original).digest("hex") !==
      "eb96c54d2a0bc77cf40681dd35ba35fab7f95b76a37b3678c8702f0ef27b05ea")
    throw Error("Unexpected SMP kernel");
  const kernel = Buffer.from(original);
  // kw_cpu_init default, jitcore.install costShift operand and overflow check.
  for (const offset of [7393274, 7612093, 7612120]) {
    if (kernel.readUInt32LE(offset) !== 0x08808041) throw Error("Unexpected i32.const");
    kernel[offset + 3] = threshold >>> 14;
  }
  if (!WebAssembly.validate(kernel)) throw Error("Invalid SMP kernel");
  return Uint8Array.from(kernel);
}

export async function thresholdKernel(threshold) {
  const bundle = readFileSync(new URL("../node_modules/unkernel/dist/unkernel.wasm", import.meta.url));
  return withThreshold(await smpKernelFromBundle(bundle), threshold);
}
