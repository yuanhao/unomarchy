// Each worker records timer service intervals on its own event loop.
// These are not measurements of CPU utilization or guest scheduler waits.
export function workerTiming(bus, id, mem) {
  let timer, last, gaps = [];
  function tick() {
    const now = performance.timeOrigin + performance.now();
    if (now - last >= 100 && gaps.length < 2048) gaps.push([last,now]);
    last = now;
  }
  bus.onmessage = ({ data }) => {
    if (!data || typeof data.request !== "string") return;
    if (timer) { clearInterval(timer); tick(); timer = null; }
    if (data.request === "stop") return;
    bus.postMessage([data.request,id,mem ? Array.from(new BigUint64Array(mem.buffer,0,256),Number) : [],gaps]);
    gaps = [];
    if (data.monitor) { last = performance.timeOrigin + performance.now(); timer = setInterval(tick,25); }
  };
}

export function timingSummary(start, end, callbacks, workers) {
  if (callbacks.length < 2 || !workers.length || callbacks.some((t,i) =>
      !Number.isFinite(t) || t < start || t > end || (i && t < callbacks[i-1])))
    return { aligned:false };
  const spans = callbacks.slice(1).map((t,i)=>[callbacks[i],t]);
  const counts = spans.map(([a,b]) => workers.filter(gaps =>
    gaps.some(([x,y])=>Math.min(y,b)-Math.max(x,a)>=50)).length);
  function group(long) {
    const indexes=spans.flatMap(([a,b],i)=>((b-a>=100)===long ? [i] : []));
    return { count:indexes.length, any:indexes.filter(i=>counts[i]>0).length,
      all:indexes.filter(i=>counts[i]===workers.length).length };
  }
  return { aligned:true, longestMs:Math.round(Math.max(...spans.map(([a,b])=>b-a))), long:group(true), short:group(false),
    worstWorkerGap:workers.map(gaps=>Math.max(0,...gaps.map(([x,y])=>y-x))).sort((a,b)=>a-b) };
}
