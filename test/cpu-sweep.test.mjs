import test from "node:test";
import assert from "node:assert/strict";
import { cpuOrder, hostBusyPercent } from "../tools/cpu-sweep.mjs";
import { MAX_CPUS } from "unkernel";

test("default leaves desktop CPU policy alone", () => {
  assert.deepEqual(cpuOrder(undefined,0),[null]);
});
test("CPU sweep alternates with no missing configurations", () => {
  assert.deepEqual(cpuOrder("4,2,1,6,8",0),[4,2,1,6,8]);
  assert.deepEqual(cpuOrder("4,2,1,6,8",1),[8,6,1,2,4]);
  assert.deepEqual(cpuOrder("2",2),[2]);
});
test("reject invalid or duplicate CPU entries before starting a VM", () => {
  for (const value of ["", "0", "1,", "-1", "2,2", "1.5", "1e1", String(MAX_CPUS+1)])
    assert.throws(() => cpuOrder(value,0), /CPUS/);
});
test("host utilization is weighted by elapsed ticks across CPUs", () => {
  const ticks = (user,idle) => ({times:{user,idle,nice:0,sys:0,irq:0}});
  const a = [ticks(10,20),ticks(30,40)];
  assert.equal(hostBusyPercent(a,[ticks(14,22),ticks(31,44)]),45.5);
  assert.equal(hostBusyPercent(a,a),null);
  assert.equal(hostBusyPercent(a,[]),null);
  assert.equal(hostBusyPercent(a,[ticks(0,0),ticks(40,50)]),null);
});
