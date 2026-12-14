import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {trialEngine} from "../tools/engine-trial.mjs";
import {summarize} from "../tools/engine-summary.mjs";
import {read,navigation,resize,scroll} from "../tools/interaction-summary.mjs";
import {qtDate} from "../site/fast-performance.mjs";

test("clock respects quoting, 12-hour time, ISO week rollover and day changes",()=>{
  const jan=new Date(2021,0,1,0,5,8), mon=new Date(2021,0,4,13,9,10);
  assert.equal(qtDate(jan,"dddd dd MMMM yyyy 'W'ww hh:mm:ss AP"),"Friday 01 January 2021 W53 12:05:08 AM");
  assert.equal(qtDate(mon,"ddd d MMM M MM yy ww H h:m:s ap"),"Mon 4 Jan 1 01 21 01 13 1:9:10 pm");
  assert.equal(qtDate(mon,"hh 'AP' 'day'"),"13 AP day");
  assert.equal(qtDate(jan,"dddd ww"),"Friday 53");
});
test("unchanged calendar day only formats the requested names once",()=>{
  const d=new Date(2030,9,12);
  let calls=0;
  d.toLocaleDateString=(...args)=>{calls++;return Date.prototype.toLocaleDateString.apply(d,args)};
  qtDate(d,"HH:mm:ss");assert.equal(calls,0);
  for(let i=0;i<30;i++) qtDate(d,"dddd HH:mm");
  assert.equal(calls,1);
});
test("engine trial rejects unknown modes and mixed settings",async()=>{
  await assert.rejects(trialEngine("other"),/Invalid/);
  await assert.rejects(trialEngine("released","",4),/Invalid/);
});
test("engine comparison needs matched trials and correct guest results",()=>{
  const rows=readFileSync(new URL("../docs/engine-trials.jsonl",import.meta.url),"utf8").trim().split("\n").map(JSON.parse);
  const a=summarize(rows);
  rows[0].pi[0].edit=99999;
  assert.deepEqual(summarize(rows),a);
  assert.throws(()=>summarize(rows.slice(1)));
  assert.throws(()=>summarize([...rows.slice(1),rows[1]]));
  rows[0].browser[0].js[2].check++;
  assert.throws(()=>summarize(rows));
});

test("interaction reports reject incomplete trials and different scroll distances",()=>{
  for(const [name,summary] of [["navigation-trials",navigation],["wayland-resize",resize],["wayland-wheel",scroll]]){
    const rows=read(name);
    assert.ok(summary(rows).length);
    assert.throws(()=>summary(rows.slice(1)));
    if(name==="wayland-wheel"){
      rows[6].y=5;
      assert.throws(()=>summary(rows));
    }
  }
});
