import { countedKernel, handlers } from "./dispatch-counters.mjs";

export async function dispatchSession() {
  const kernel = Uint8Array.from(await countedKernel({vector:true}));
  const bus = new BroadcastChannel(process.env.UNO_PAIRS = crypto.randomUUID());
  const counters = new Map();
  bus.unref();
  bus.onmessage = ({ data }) => counters.set(data.id, new BigUint64Array(data.buffer, 0, 257));
  function snapshot() {
    if (counters.size !== 4) throw Error("Run counts with --import ./tools/pair-worker.mjs");
    const values = Array(257).fill(0);
    for (const mem of counters.values())
      for (let i=0; i<values.length; i++) values[i] += Number(Atomics.load(mem, i));
    return values;
  }
  function delta(before) {
    const diff = snapshot().map((n,i) => n - before[i]);
    return {
      ops: Object.fromEntries(handlers.map((h,i) => [h,diff[i]])),
      vectorAddSub: diff[256],
      slowLoads: diff.slice(128,256).reduce((a,b) => a+b, 0)
    };
  }
  return { kernel, snapshot, delta, close: () => bus.close() };
}
