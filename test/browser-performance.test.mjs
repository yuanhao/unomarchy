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
