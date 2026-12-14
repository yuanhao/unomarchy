// A worker owns one guest CPU in the pinned unkernel build. Classify
// the first occurrence per worker separately from later local repeats.
export function moduleCensus() {
  const buckets = new Map(), workers = new Set();
  const totals = { modules:0, bytes:0, unique:0, local:0, cross:0, localBytes:0, crossBytes:0 };
  return {
    add(worker, bytes) {
      if (!(bytes instanceof Uint8Array) || !bytes.length) throw Error("Invalid module");
      if (totals.bytes + bytes.length > 128 * 1024 * 1024) throw Error("Census limit exceeded");
      workers.add(worker);
      totals.modules++;
      totals.bytes += bytes.length;
      let bucket = buckets.get(bytes.length);
      if (!bucket) buckets.set(bytes.length, bucket = []);
      const match = bucket.find(item => item.bytes.every((v,i) => bytes[i] === v));
      if (!match) {
        totals.unique++;
        bucket.push({bytes,seen:new Set([worker])});
        return;
      }
      const kind = match.seen.has(worker) ? "local" : "cross";
      totals[kind]++;
      totals[kind + "Bytes"] += bytes.length;
      match.seen.add(worker);
    },
    snapshot() { return {...totals, workers:workers.size}; }
  };
}

// Instrument successful installations only. Pass the very same byte copy
// to the Module constructor and observer. Only the generated module is copied.
export function traceModules(source, channel) {
  if (!/^[a-f0-9]{32}$/.test(channel)) throw Error("Invalid channel");
  const compile = "u=new WebAssembly.Module(c.buffer instanceof ArrayBuffer?l:l.slice())";
  const success = "i.compiled++,i.bytes+=s,this.#x()";
  for (const token of [compile,success])
    if (source.split(token).length !== 4) throw Error("Unexpected unkernel compile path");
  return source.replaceAll(compile,"moduleBytes=l.slice(),u=new WebAssembly.Module(moduleBytes)")
    .replaceAll(success, "i.compiled++,i.bytes+=s," +
      "(globalThis.__censusBus??=new BroadcastChannel(`"+channel+"`)).postMessage([" +
      "globalThis.__censusWorker??=crypto.randomUUID(),moduleBytes]),this.#x()");
}
