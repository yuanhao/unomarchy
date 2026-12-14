import { MAX_CPUS } from "unkernel";

// Alternate the order to balance first-run effects across paired rounds.
export function cpuOrder(value, round) {
  if (value === undefined) return [null];
  const counts = value.split(",").map(s => {
    if (!/^[1-9]\d*$/.test(s) || +s > MAX_CPUS)
      throw Error("CPUS must be comma-separated integers from 1 to " + MAX_CPUS);
    return +s;
  });
  if (new Set(counts).size !== counts.length) throw Error("Duplicate CPUS entry");
  return round % 2 ? counts.reverse() : counts;
}

// Machine-wide counters. Background activity is included.
export function hostBusyPercent(before, after) {
  if (!before.length || before.length !== after.length) return null;
  let total = 0, idle = 0;
  for (const [i, cpu] of after.entries()) {
    for (const key of ["user","nice","sys","idle","irq"]) {
      const elapsed = cpu.times[key] - before[i].times[key];
      if (!Number.isFinite(elapsed) || elapsed < 0) return null;
      total += elapsed;
      if (key === "idle") idle += elapsed;
    }
  }
  return total ? Math.round(1000 * (total - idle) / total) / 10 : null;
}
