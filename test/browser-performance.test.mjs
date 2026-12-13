import test from "node:test";
import assert from "node:assert/strict";
import { summarize,fixture } from "../tools/browser-workload.mjs";
import { runInNewContext } from "node:vm";
test("frame percentiles",()=>{
  assert.deepEqual(summarize([]),{count:0,median:null,p95:null});
  assert.deepEqual(summarize([4,1,3,2]),{count:4,median:2,p95:4});
});
test("local Chromium fixture runs the DOM, scrolling and key probes",()=>{
  let press,t=0;
  const document={body:{style:{},append(){}},createElement:()=>({})};
  runInNewContext(fixture.split("<script>")[1].split("</script>")[0],{document,performance,scrollBy(){},
    requestAnimationFrame:f=>f(t+=16),addEventListener:(k,fn)=>{press=fn}});
  assert.equal(document.title,"UNO_READY"); press();
  assert.equal(JSON.parse(document.title.slice(document.title.indexOf("{"))).frame.count,90);
});

import { browserLifecycle, warmDelay } from "../site/fast-performance.mjs";
test("avoid unsolicited work on constrained machines",()=>{
  for (const opts of [{phone:true},{memory:1024},{hostMemory:2},{connection:{saveData:true}},{connection:{effectiveType:"3g"}},{warm:"0"}])
    assert.equal(warmDelay(opts),null);
  assert.equal(warmDelay({phone:true,warm:"1",memory:1024}),6000);
  assert(warmDelay({cached:true})<warmDelay({cached:false}));
});
function setup(out) {
  const events=[];
  const browser=browserLifecycle({visible:()=>true,out,requestPack(){events.push("pack");return true},stamp:k=>events.push(k)});
  return {browser,events};
}
test("a manual launch wins while default browser is checked",async()=>{
  const {browser,events}=setup(async()=>"eligible");
  const job=browser.warm();
  browser.launch("omarchy-launch-browser");
  await job;
  assert.equal(browser.phase,"skipped");
  assert.deepEqual(events,["pack","browserRequested"]);
});
test("one pack for concurrent warmup and user launches, no fixed sleep",async()=>{
  const calls=[];
  const {browser,events}=setup(async cmd=>{calls.push(cmd);return cmd.includes("echo eligible")?"eligible":"ready"});
  await Promise.all([browser.warm(),browser.warm(),Promise.resolve().then(()=>browser.launch("exec /usr/bin/chromium"))]);
  browser.launch("omarchy-launch-webapp https://example.com");
  assert.equal(calls.filter(s=>s.includes("--no-startup-window")).length,1);
  assert(calls.some(s=>s.startsWith("sudo -n renice")));
  assert.deepEqual(events,["pack","warmStart","browserRequested","warm"]);
});
test("a missing socket never reports readiness",async()=>{
  const {browser,events}=setup(async cmd=>cmd.includes("echo eligible")?"eligible":"");
  await browser.warm();
  assert.equal(browser.phase,"unconfirmed");
  assert(!events.includes("warm"));
});
test("alternate browser and unrelated commands don't start prefetch",async()=>{
  const {browser,events}=setup(async()=>"");
  browser.launch("exec unomarchy-own-browser");await browser.warm();
  assert.deepEqual(events,[]);
});

import { renderScale, serialized, cropCanvas } from "../site/fast-performance.mjs";
test("render scale keeps quality by default and clamps at 1x",()=>{
  assert.equal(renderScale(2,null),2);
  assert.equal(renderScale(2,10),2);
  assert.equal(renderScale(2,85),1.7);
  assert.equal(renderScale(2,70),1.4);
  assert.equal(renderScale(1,60),1);
});
test("crop is stable after CSSOM serialization and restores dimensions",()=>{
  let writes=0,clip="";
  const c={width:1400,height:840,style:{width:"500px",height:"600px",
    set clipPath(v){writes++;clip=v.replaceAll("0px ","0 ")},get clipPath(){return clip}}};
  assert(cropCanvas(c,1.4));
  assert(Math.abs(parseFloat(c.style.width)-1000)<.01);
  assert.equal(cropCanvas(c,1.4),false);
  c.style.width="500px";
  assert(cropCanvas(c,1.4));
  assert.equal(writes,1);
  c.width=700;cropCanvas(c,1.4);
  assert.equal(c.style.width,"500px");assert.equal(clip,"");
});
test("guest reads serialize and combine repeated refresh requests",async()=>{
  let calls=0, release;
  const read=serialized(async()=>{if(++calls===1)await new Promise(r=>{release=r})});
  const first=read();await Promise.resolve();
  read();read();read();release();await first;
  assert.equal(calls,2);await read();assert.equal(calls,3);
});

import { launcherRefresh } from "../site/fast-performance.mjs";
for (const enabled of [false,true]) for (const cached of [false,true]) {
  test(`launcher enabled=${enabled}, cached=${cached} completes once`, () => {
    const calls = [];
    let tick, cancelled = false;
    const queue = launcherRefresh(enabled, (fn, delay) => {
      assert.equal(delay,30000);
      tick=fn;
      return 123;
    }, id => { assert.equal(id,123); cancelled=true; });
    queue.start({cached, versions:()=>calls.push("versions"), icons:()=>calls.push("icons")});
    assert.deepEqual(calls, enabled ? cached ? [] : ["icons"] : ["versions","icons"]);
    assert.equal(!!tick,enabled);
    queue.demand();
    queue.demand();
    tick?.();
    assert.equal(cancelled,enabled);
    assert.deepEqual(calls.sort(),["icons","versions"]);
  });
}
test("opening grid while app list loads bypasses the delay",()=>{
  const queue=launcherRefresh(true,()=>assert.fail("unexpected timer"));
  queue.demand();
  let total=0;
  queue.start({cached:true,versions:()=>total++,icons:()=>total++});
  assert.equal(total,2);
});
test("launcher timeout completes without user interaction",()=>{
  let tick,total=0;
  const queue=launcherRefresh(true,fn=>{tick=fn},()=>{});
  queue.start({cached:true,versions:()=>total++,icons:()=>total++});
  tick(); queue.demand();
  assert.equal(total,2);
});
