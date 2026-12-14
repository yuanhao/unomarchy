// Take two cumulative unkernel snapshots around one phase. Return small
// aggregates instead of transferring every guest PC to the test driver.
export function phaseDelta(before, after) {
  function subtract(a, b) {
    return Object.fromEntries(Object.keys(b).filter(k => typeof b[k] === "number").map(k => [k, Math.round(b[k] - (a[k] ?? 0))]));
  }
  const metrics = {
    gpu: subtract(before.gpu, after.gpu),
    jit: subtract(before.jit, after.jit)
  };
  if (after.slow) metrics.slow = subtract(before.slow,after.slow);
  if (after.ops) metrics.ops = subtract(before.ops,after.ops);
  if (after.trace) metrics.trace = after.trace;
  if (!before.profile || !after.profile) return metrics;
  const a = before.profile, b = after.profile;
  const snapshots = [[a,-1],[b,1]];
  function top(field, key) {
    const totals = new Map();
    for (const [report,sign] of snapshots) for (const row of report[field]) {
      const id = key(row);
      const samples = row.timeSamples ?? row.user + row.kernel;
      totals.set(id, (totals.get(id) || 0) + sign * samples);
    }
    return [...totals].filter(([,n]) => n > 0).sort((x,y) => y[1]-x[1]).slice(0,8);
  }
  const tiers = {};
  for (const [report, sign] of snapshots) for (const row of report.rows) {
    for (const [tier,n] of Object.entries(row.tiers ?? {}))
      tiers[tier] = (tiers[tier] || 0) + sign * n;
  }
  return {
    ...metrics, tiers, totals:subtract(a.totals,b.totals),
    cpu:b.perCpu.map((row,i) => row.user - a.perCpu[i].user),
    comms:top("comms", r => r.comm),
    files:top("files", r => r.path.split("/").pop()),
    sites:top("sites", r => r.path.split("/").pop() + "+" + r.off)
  };
}
