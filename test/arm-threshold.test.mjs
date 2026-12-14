import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { thresholdKernel, withThreshold } from "../tools/arm-threshold.mjs";

import { labKernel } from "../tools/arm-variant.mjs";
import { vectorPrefix } from "../tools/arm-vector.mjs";
import { countedKernel } from "../tools/dispatch-counters.mjs";
import { compareThresholds } from "../tools/arm-comparison.mjs";

const rows = name => readFileSync(new URL("../docs/arm-" + name + ".jsonl", import.meta.url),
  "utf8").trim().split("\n").map(JSON.parse);

test("the stock control is byte-identical to the pinned SMP build", async () => {
  const stock = await thresholdKernel(131072);
  assert.equal(createHash("sha256").update(stock).digest("hex"),
    "eb96c54d2a0bc77cf40681dd35ba35fab7f95b76a37b3678c8702f0ef27b05ea");
  for (const threshold of [32768, 65536, 262144, 524288]) {
    const changed = withThreshold(stock, threshold);
    assert(WebAssembly.validate(changed));
    for (const offset of [7393277, 7612096, 7612123]) {
      assert.equal(changed[offset] * 16384, threshold);
      assert.equal(stock[offset], 8);
      changed[offset] = 8;
    }
    assert.deepEqual(changed, stock);
  }
  for (const invalid of [-1, 0, 100000, NaN, 1048576]) {
    assert.throws(() => withThreshold(stock, invalid), /Unsupported/);
  }
  stock[0] ^= 1;
  assert.throws(() => withThreshold(stock, 65536), /Unexpected SMP/);
});

test("the lab only accepts named variants and emits valid modules", async () => {
  await assert.rejects(labKernel('defer"><script>'), /ARM_VARIANT/);
  const control = await labKernel("stock");
  const simd = await labKernel("simd");
  assert.equal(createHash("sha256").update(simd).digest("hex"),
    "04a4ce4836df50f4d41d0baf18a1c9fe984eaa0fa2d615d3fbfa23488af25d24");
  assert.equal(simd.length, control.length + vectorPrefix().length);
  assert(WebAssembly.validate(simd));
  assert(WebAssembly.validate(await countedKernel({vector:true})));
  await assert.rejects(countedKernel({vector:true,pairs:true}), /single dispatch/);
});

test("the vector comparison covers paired workloads and supported operations", () => {
  const family = rows("vector-family");
  assert.equal(family.length, 192);
  family.forEach((row,i) => {
    assert.equal(row.vector, i >= 48 && i < 144);
    assert.equal(row.jit, false);
    assert.equal(row.groups, 8000096);
    assert.equal(row.op, family[i % 48].op);
    assert(row.ns > 0);
  });
  const counts = rows("vector-counts"), apps = rows("vector-apps");
  assert.equal(counts.length, 9);
  assert.deepEqual(counts.map(r => r.name), apps.map(r => r.name));
  assert(apps.every(r => r.vector && r.mode === "time" && r.ms > 0));
  assert(counts.some(r => r.vectorAddSub > 0));
  assert(counts.every(r => r.vectorAddSub >= 0 && r.vectorAddSub <= r.ops.generic));
});

test("ARM comparison rejects missing, misordered and mixed measurements", () => {
  for (const kind of ["apps", "agents"]) {
    const data = rows("threshold-" + kind);
    assert.equal(compareThresholds(data, kind).length, kind === "apps" ? 9 : 5);
    assert.throws(() => compareThresholds(data.slice(1), kind), /Incomplete/);
    for (const change of [{name:"other"}, {ms:0}, {threshold:524288}, {mode:"counts"}]) {
      assert.throws(() => compareThresholds([{...data[0], ...change}, ...data.slice(1)], kind));
    }
  }
});
