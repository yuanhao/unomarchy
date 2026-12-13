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
