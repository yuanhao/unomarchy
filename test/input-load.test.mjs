import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {inputLoad} from "../tools/input-load-summary.mjs";
import {dashboard} from "../tools/performance-dashboard.mjs";

test("input traces have complete, ordered markers and plausible timestamps",()=>{
  for(const series of ["load","sweep","burst"]){
    const text=readFileSync(new URL("../docs/benchmarks/input-"+series+".jsonl",import.meta.url),"utf8");
    const rows=text.trim().split("\n").map(line=>JSON.parse(line));
    const summary=inputLoad(rows,series);
    for(const result of summary){
      for(const app of ["foot","chromium"]){
        assert(result[app].p95>=result[app].p50);
        assert.equal(result[app].byBoot.length,4);
      }
    }
    assert.throws(()=>inputLoad(rows.slice(1),series));
    assert.throws(()=>inputLoad(rows.toReversed(),series));
    rows[0].foot.samples[0][1]=999999;
    assert.throws(()=>inputLoad(rows,series));
  }
});

test("performance dashboard matches checked-in observations",()=>{
  assert.equal(dashboard(),readFileSync(new URL("../docs/performance-dashboard.md",import.meta.url),"utf8"));
});
