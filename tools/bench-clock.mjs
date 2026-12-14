import {execFileSync} from "node:child_process";
import assert from "node:assert/strict";
import {qtDate} from "../site/fast-performance.mjs";
const old=execFileSync("git",["show","47df4ddf3b2b0fe290e99fca17f0496554406fff:site/fast.mjs"],
  {cwd:new URL("../",import.meta.url),encoding:"utf8"});
const baseline=new Function(old.slice(old.indexOf("const two ="),old.indexOf("let clockFormat ="))+"\nreturn qtDate;")();
const formats=["dddd HH:mm","d MMMM 'W'ww yyyy","HH\n—\nmm","'AP' hh:mm:ss ap","ddd MMM dd MM M yy H h m s AP"];
const cases=Array.from({length:300},(_,i)=>[new Date(2026,11,31,23,58,i),formats[i%formats.length]]);
for(const [d,f] of cases)assert.equal(qtDate(d,f),baseline(d,f));
for(const pass of [0,1,2,3,4]){
  for(const fn of pass%2?[qtDate,baseline]:[baseline,qtDate]){
    let checksum=0;
    const t=performance.now();
    for(const [d,f] of cases)checksum+=fn(d,f).length;
    console.log(JSON.stringify({pass,variant:fn===baseline?"previous":"cached",ms:+(performance.now()-t).toFixed(3),checksum}));
  }
}
