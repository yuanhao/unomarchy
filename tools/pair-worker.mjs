// Publish only the profiling memory. Sleeping CPUs cannot answer messages.
import {attachClock,stride} from "./decode-clock.mjs";
import { isMainThread, threadId } from "node:worker_threads";
if(isMainThread&&stride(process.env.UNO_LAB_HEAT))globalThis.unoDecodeClock=true;
if (!isMainThread && process.env.UNO_PAIRS) {
  const instantiate = WebAssembly.instantiate;
  WebAssembly.instantiate = async (...args) => {
    const period=stride(process.env.UNO_LAB_HEAT);
    const clock=period&&args[1]?.unkernel?.kw_host_jit_free&&
      WebAssembly.Module.exports(args[0]).some(e=>e.name==="opCounts")
      ?attachClock(args[1].unkernel,period):null;
    const instance = await instantiate(...args);
    const mem = instance.exports?.opCounts;
    if (mem) {
      if(period&&!clock)throw Error("Missing CPU clock");
      clock?.(mem.buffer);
      const bus = new BroadcastChannel(process.env.UNO_PAIRS);
      bus.postMessage({id:threadId,buffer:mem.buffer});
      bus.close();
    }
    return instance;
  };
}
