// Publish only the profiling memory. Sleeping CPUs cannot answer messages.
import { isMainThread, threadId } from "node:worker_threads";
if (!isMainThread && process.env.UNO_PAIRS) {
  const instantiate = WebAssembly.instantiate;
  WebAssembly.instantiate = async (...args) => {
    const instance = await instantiate(...args);
    const mem = instance.exports?.opCounts;
    if (mem) {
      const bus = new BroadcastChannel(process.env.UNO_PAIRS);
      bus.postMessage({id:threadId,buffer:mem.buffer});
      bus.close();
    }
    return instance;
  };
}
