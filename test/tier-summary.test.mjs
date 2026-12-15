import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compare} from "../tools/tier-summary.mjs";
const read=name=>readFileSync(new URL("../docs/benchmarks/tier-"+name+".jsonl",import.meta.url),"utf8").trim().split("\n").map(line=>JSON.parse(line));
const counters=read("counts");
test("paired execution agrees with the separate counter build",()=>{
  for(const name of ["pair-a","pair-b"]){
    const rows=read(name);
    const expected=compare(counters,rows);
    rows[0].ms+=1000;
    assert.deepEqual(compare(counters,rows),expected);
    assert.throws(()=>compare(counters,rows.slice(1)));
    rows[1].instructions++;
    assert.throws(()=>compare(counters,rows));
  }
});
