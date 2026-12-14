import { moduleCensus } from "./jit-reuse.mjs";
import { scrollFixture } from "./browser-workload.mjs";
import { phaseDelta } from "./scroll-profile.mjs";

const params = new URLSearchParams(location.search);
if (location.hostname !== "127.0.0.1" || ["keep","net","sw","warm","idle","native"].some(k => params.get(k) !== "0"))
  throw Error("Use a disposable local desktop with the documented scroll-test options");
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
async function wait(read) {
  const end = now() + 180000;
  while (now() < end && !window.bootErr) {
    const value = read();
    if (value) return value;
    await sleep(40);
  }
  throw Error("Missing milestone");
}
async function snapshot() {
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
  return { profile, jit:{...window.vm.stats().jit}, gpu:{...window.gpuStat} };
}
const win = () => window.tiler?.windows().find(w => /chrom/i.test(w.appId));
try {
  record("boot",{cost:__JIT_COST__,width:innerWidth,height:innerHeight,dpr:devicePixelRatio});
  await wait(() => window.readyMs);
  await window.sh("printf %s " + btoa(scrollFixture) + " | base64 -d > /tmp/uno-bench.html");
  const booted = await snapshot();
  record("launch", {ready:window.readyMs,cpus:window.vm.stats().cpus,hz:booted.profile?.hz,trace:booted.trace});
  window.detach("chromium file:///tmp/uno-bench.html");
  await wait(() => win()?.title.includes("LOADED"));
  record("loaded",phaseDelta(booted,await snapshot()));
  for (let i=1; i<=4; i++) {
    await sleep(900);
    const before = await snapshot();
    if (!win()?.focused) throw Error("Lost focus");
    const start = now();
    for (const type of ["keydown","keyup"])
      document.activeElement.dispatchEvent(new KeyboardEvent(type,{bubbles:true,cancelable:true,key:"a",code:"KeyA"}));
    const match = await wait(() => win()?.title.match(new RegExp("END"+i+" (\\{.*\\})")));
    const ms = now()-start, guest = JSON.parse(match[1]);
    if (guest.sum !== 59628255 || guest.frame.count !== 120 || Math.abs(guest.y - (i%2 ? 2904 : 0)) > 1)
      throw Error("Unexpected scroll result");
    record("scroll"+i,{ms,guest,...phaseDelta(before,await snapshot())});
  }
  record("complete");
} catch (error) {
  record("failed",{error:error.message});
}
if (bus) bus.close();
panel.style.cssText += ";max-height:70vh;max-width:95vw;overflow:auto;user-select:text;white-space:pre-wrap";
panel.textContent = results.map(row => JSON.stringify(row)).join("\n");
