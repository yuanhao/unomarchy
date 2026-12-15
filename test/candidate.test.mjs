import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {paired,pace,summary} from "../tools/candidate-summary.mjs";
const read=name=>readFileSync(new URL("../docs/benchmarks/candidate-"+name+".jsonl",import.meta.url),"utf8").trim().split("\n").map(line=>JSON.parse(line));
test("all campaigns include complete pairs in both orders",()=>{
  const results=summary();
  assert.equal(results.agent.pi.workflow.pairs,8);
  assert.equal(results.assets.primary.ms.pairs,8);
  assert.equal(results.pace.foot.typicalKey.pairs,80);
  const rows=read("filter");
  const check=data=>paired(data,["logs","random"],"pair","gnu",["ms","decodeMs"]);
  assert.throws(()=>check(rows.slice(1)));
  rows[2].mode=rows[3].mode;
  assert.throws(()=>check(rows));
  const typing=read("pace");
  typing[0].samples.shift();
  assert.throws(()=>pace(typing));
});
test("local launcher links are disposable with isolated offline demos",()=>{
  const html=readFileSync(new URL("../tools/try.html",import.meta.url),"utf8");
  const links=[...html.matchAll(/<a href="([^"]+)"/g)].map(m=>new URL(m[1].replaceAll("&amp;","&"),"http://localhost"));
  assert.equal(links.length,5);
  assert.equal(links[4].searchParams.get("js"),"early");
  links[4].searchParams.delete("js");
  assert.equal(links[4].href,links[2].href);
  assert(links.every(u=>!u.searchParams.has("js")));
  for(const u of links){
    assert.equal(u.pathname,"/desktop");
    assert.equal(u.searchParams.get("keep"),"0");
    assert.equal(u.searchParams.has("wipe"),false);
    assert.equal(u.searchParams.has("pace"),false);
    if(u.searchParams.has("demo")){
      assert.equal(u.searchParams.get("net"),"0");
      assert(!u.searchParams.has("relay"));
    }else assert.equal(u.searchParams.get("relay"),"/wisp/");
  }
});

test("the two-hour trace is complete and rejects partial or invalid input",async()=>{
  const {summarizeSoak}=await import("../tools/soak-summary.mjs");
  const rows=read("soak");
  const result=summarizeSoak(rows);
  assert.equal(result.foot.keys+result.chromium.keys,2410);
  assert(result.longestGapMs<31000);
  assert.throws(()=>summarizeSoak(rows.slice(1)));
  rows[80].chromium.pop();
  assert.throws(()=>summarizeSoak(rows));
});

test("guest JS comparison requires matching checksums and counterbalanced launches",async()=>{
  const {guestJS}=await import("../tools/candidate-summary.mjs");
  const rows=read("js");
  assert.deepEqual(guestJS(rows).search,{before:500,after:394,wins:8,pairs:8});
  assert.throws(()=>guestJS(rows.slice(1)));
  rows[1].check++;
  assert.throws(()=>guestJS(rows));
  rows[1].check--;
  rows[4].mode="stock";
  assert.throws(()=>guestJS(rows));
});

test("pixel comparison rejects missing keys and invalid timings",async()=>{
  const {searchPixels}=await import("../tools/candidate-summary.mjs");
  const rows=read("search");
  assert.equal(searchPixels(rows).perLaunchMedian.pairs,4);
  rows[2].samples[0]=0;
  assert.throws(()=>searchPixels(rows));
  rows[2].samples.shift();
  assert.throws(()=>searchPixels(rows));
});
