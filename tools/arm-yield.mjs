// Laboratory only. Keep the 20 ms guest timer tick, idle waits and device
// timeouts untouched. Change only the two e33fa0c KW_YIELD_NS comparisons.
import {thresholdKernel} from "./arm-threshold.mjs";

export async function yieldKernel(ms) {
  if (![2,4,8,20].includes(ms)) throw Error("Unsupported yield interval");
  const kernel = await thresholdKernel(131072); // verifies the pinned SMP build
  // kw_cond_resched_poll uses elapsed < N. user_mode_loop uses elapsed > N-1.
  for (const [offset,adjust,op] of [[116999,0,0x54],[174606,1,0x56]]) {
    if (kernel[offset] !== 0x42 || kernel[offset+5] !== op)
      throw Error("Unexpected yield comparison");
    for (let i=0;i<4;i++) {
      const byte = interval => (((interval*1000000-adjust) >>> (i*7)) & 127) | (i<3?128:0);
      if (kernel[offset+1+i]!==byte(20)) throw Error("Unexpected yield constant");
      kernel[offset+1+i]=byte(ms);
    }
  }
  if (!WebAssembly.validate(kernel)) throw Error("Invalid kernel");
  return kernel;
}
