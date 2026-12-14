// Development only. Implements the unkernel SamplerInit protocol using
// a nested dedicated worker. Never patch the installed dependency in place.
function sampleLoop() {
  self.onmessage = ({ data }) => {
    const { cpus, periodMs, irq0, bit, words } = data;
    const counters = new Int32Array(data.ctl);
    const ram = new Int32Array(data.buffer);
    const flag = 1 << bit;
    while (Atomics.wait(counters, 0, 0, periodMs) === "timed-out") {
      for (let cpu = 0; cpu < cpus; ++cpu) {
        const address = cpu ? Atomics.load(ram, (words >>> 2) + cpu) : irq0;
        if (!address) continue;
        Atomics.add(counters, 1 + cpu, 1);
        if (Atomics.or(ram, address >>> 2, flag) & flag)
          Atomics.add(counters, 1 + cpus + cpu, 1);
      }
    }
  };
}

function spawnSampler(init) {
  const blob = new Blob(["(", sampleLoop.toString(), ")()"], { type:"text/javascript" });
  const url = URL.createObjectURL(blob);
  const worker = new Worker(url);
  URL.revokeObjectURL(url);
  worker.postMessage(init);
  return { stop() {
    const ctl = new Int32Array(init.ctl);
    Atomics.store(ctl, 0, 1);
    Atomics.notify(ctl, 0);
    worker.terminate();
  } };
}

export function withWebSampler(source) {
  // Pinned e33fa0c embeds the main kernel worker as a JS string.
  const signature = "devices:hf,spawnCpu:Hd,whyNoCpus:";
  if (source.includes("spawnSampler:function spawnSampler") || source.split(signature).length !== 2)
    throw Error("Unexpected unkernel worker. Check revision and SamplerInit before updating.");
  const factory = spawnSampler.toString().replace("sampleLoop.toString()", JSON.stringify(sampleLoop.toString()));
  const property = JSON.stringify("spawnSampler:" + factory + ",").slice(1,-1);
  return source.replace(signature, () => property + signature);
}

// Lab comparison only. Pin the existing KW_JIT_COST knob in the main
// kernel worker and both bundled copies of the secondary CPU worker.
export function withPinnedCost(source, mode) {
  if (mode !== "base" && mode !== "late") throw Error("Unknown JIT cost");
  const pattern = /\b(?:pl|d)\(`KW_JIT_COST`\)/g;
  if (source.match(pattern)?.length !== 3) throw Error("Unexpected unkernel JIT layout");
  return source.replace(pattern, mode === "base" ? "`1`" : "`2`");
}
