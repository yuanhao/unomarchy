import { timingSummary } from "./scroll-timing.mjs";
import { moduleCensus } from "./jit-reuse.mjs";
import { scrollFixture, transitionFixture } from "./browser-workload.mjs";
import { phaseDelta } from "./scroll-profile.mjs";

const params = new URLSearchParams(location.search);
if (location.hostname !== "127.0.0.1" || ["keep","net","sw","warm","idle","native"].some(k => params.get(k) !== "0"))
  throw Error("Use a disposable local desktop with the documented scroll-test options");
const dispatch = __DISPATCH__ && new BroadcastChannel(__DISPATCH__);
async function counts(cpus,monitor) {
  const pages = new Map(), request = crypto.randomUUID();
  dispatch.onmessage = ({ data }) => {
    if (Array.isArray(data) && data[0] === request) pages.set(data[1],data);
  };
  dispatch.postMessage({request,monitor});
  const timingOnly = location.pathname.startsWith("/pipeline-");
  const attempts = timingOnly ? 1000 : 200;
  for (let i=0; i<attempts && pages.size<cpus; i++) await sleep(20);
  if (pages.size !== cpus) throw Error("Expected " + cpus + " counter pages, received " + pages.size);
  const snapshots = [...pages.values()];
  if (timingOnly) return {workerGaps:snapshots.map(row=>row[3])};
  const values = {};
  const labels = __HANDLERS__;
  for (let i=0; i<256; i++) {
    const n = snapshots.reduce((sum,page)=>sum+page[2][i],0);
    if (!labels[i] && n) throw Error("Unrecognized handler");
    if (n) values[labels[i]]=n;
  }
  const slow = {};
  for (const [key,n] of Object.entries(values)) if (key.startsWith("slow_")) {
    const op=key.slice(5);
    if (!/^ldr(8|16|32|64)_i$/.test(op) || n>(values[op] ?? 0)) throw Error("Invalid load count "+key);
    slow[op]=n;
    delete values[key];
  }
  return {ops:values,slow,workerGaps:snapshots.map(row=>row[3])};
}
const census = moduleCensus();
const bus = __CENSUS__ && new BroadcastChannel(__CENSUS__);
let censusError;
if (bus) bus.onmessage = ({ data }) => {
  try { census.add(...data); }
  catch (error) { censusError = error; bus.close(); }
};
const panel = document.createElement("pre");
panel.style.cssText = "position:fixed;bottom:0;left:0;background:#111;color:white;z-index:99999999";
document.body.append(panel);
let hidden = document.hidden;
document.addEventListener("visibilitychange", () => { hidden ||= document.hidden; });
const results = [];
const now = () => Math.round(performance.now());
function record(stage, data = {}) {
  panel.textContent = stage;
  results.push({stage,hidden,t:now(),...data});
}
const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));
async function wait(read,timeout=180000) {
  const end = now() + timeout;
  while (now() < end && !window.bootErr) {
    const value = read();
    if (value) return value;
    await sleep(40);
  }
  throw Error("Missing milestone");
}
async function snapshot(monitor=false) {
  const profile = params.has("profile") ? await window.vm.profile() : null;
  if (profile && !profile.timeSampling) throw Error("No time sampler");
  if (bus) {
    // Let queued worker messages and the secondary CPU mirrors converge.
    for (let i=0; i<100; i++) {
      if (censusError) throw censusError;
      const trace = census.snapshot(), jit = window.vm.stats().jit;
      if (trace.modules === jit.compiled && trace.bytes === jit.bytes)
        return { trace, profile, jit:{...jit}, gpu:{...window.gpuStat} };
      await sleep(50);
    }
    throw Error("Census differs from kernel counters. Use a fresh server and one tab.");
  }
  return { ...(dispatch ? await counts(window.vm.stats().cpus,monitor) : {}), profile, jit:{...window.vm.stats().jit}, gpu:{...window.gpuStat} };
}
const win = () => window.tiler?.windows().find(w => /chrom/i.test(w.appId));
const transitions=params.get("transitions")==="1";
async function probeTransitions() {
  const full=devicePixelRatio;
  if (full<=1 || params.has("render")) throw Error("Start at full resolution on a high-DPI host");
  try {
    for(let i=0;i<=4;i++) {
      if (i) await sleep(900);
      const start=now(), scale=i%2 ? Math.max(1,Math.round(full*84)/120) : full;
      if (i) window.wl.output.setScale(scale);
      const match=await wait(()=>win()?.title.match(new RegExp("SCALE"+i+" (\\{.*\\})")),i?15000:180000);
      const guest=JSON.parse(match[1]);
      if (guest.sum!==59628255) throw Error("Incorrect page checksum");
      record("scale"+i,{scale,ms:now()-start,guest});
    }
  } finally { window.wl.output.setScale(null); }
}
try {
  record("boot",{cost:__JIT_COST__,width:innerWidth,height:innerHeight,dpr:devicePixelRatio});
  await wait(() => window.readyMs);
  await window.sh("printf %s " + btoa(transitions ? transitionFixture : scrollFixture) + " | base64 -d > /tmp/uno-bench.html");
  const booted = await snapshot();
  record("launch", {ready:window.readyMs,cpus:window.vm.stats().cpus,hz:booted.profile?.hz,trace:booted.trace});
  const flags=location.pathname==="/pipeline-raster" ? " --num-raster-threads=2" : "";
  window.detach("chromium"+flags+" file:///tmp/uno-bench.html");
  if (transitions) await probeTransitions();
  else {
    await wait(() => win()?.title.includes("LOADED"));
    record("loaded",phaseDelta(booted,await snapshot()));
    for (let i=1; i<=4; i++) {
      await sleep(900);
      const before = await snapshot(true);
      if (!win()?.focused) throw Error("Lost focus");
      if (dispatch) window.scrollImages=[];
      const start = now(), wall = performance.timeOrigin + performance.now();
      for (const type of ["keydown","keyup"])
        document.activeElement.dispatchEvent(new KeyboardEvent(type,{bubbles:true,cancelable:true,key:"a",code:"KeyA"}));
      const match = await wait(() => win()?.title.match(new RegExp("END"+i+" (\\{.*\\})")));
      const ms = now()-start, guest = JSON.parse(match[1]);
      if (!Number.isFinite(guest.y) || guest.sum !== 59628255 || guest.frame.count !== 120 || Math.abs(guest.y - (i%2 ? 2904 : 0)) > 1)
        throw Error("Unexpected scroll result "+ JSON.stringify(guest));
      const end = performance.timeOrigin + performance.now(), images=window.scrollImages;
      delete window.scrollImages;
      const after=await snapshot();
      if (dispatch) {
        guest.timing=timingSummary(wall,end,images,after.workerGaps);
      }
      record("scroll"+i,{ms,guest,...phaseDelta(before,after)});
    }
  }
  record("complete");
} catch (error) {
  record("failed",{error:error.message});
}
if (dispatch) {
  delete window.scrollImages;
  dispatch.postMessage({request:"stop"});
  dispatch.close();
}
if (bus) bus.close();
panel.style.cssText += ";max-height:70vh;max-width:95vw;overflow:auto;user-select:text;white-space:pre-wrap";
panel.textContent = results.map(row => JSON.stringify(row)).join("\n");
