import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const stock = 131072, deferred = 524288;
const apps = ["shell-sort","git-search","vim-edit","sqlite","python","gzip","image","chromium-start","chromium-script"];
const agents = ["yoyo","codex","pi","claude","opencode"];

function pairedRuns(rows, kind, registers) {
  const names = kind === "agents" ? agents : kind === "apps" ? apps : [];
  if (!names.length || rows.length !== names.length * 4) throw Error("Incomplete comparison");
  rows.forEach((row, i) => {
    const run = Math.floor(i / names.length);
    const reverse = run >= 2;
    const pos = i % names.length;
    const count = kind === "agents" ? names.length : 7;
    const expected = names[reverse && pos < count ? count - 1 - pos : pos];
    const valid = kind === "apps" ?
      row.mode === "time" && row.cost === "auto" && row.reverse === reverse && !row.vector :
      row.pass === "first" && row.mode === (expected === "yoyo" ? "image" : "mount") &&
      row.version === rows.find(r => r.name === expected).version && !!row.version && !row.totals && !row.ops;
    const candidate = run === 1 || run === 2;
    const threshold = !registers && candidate ? deferred : stock;
    if ((row.registers ?? false) !== (registers && candidate) ||
        !valid || row.name !== expected || row.threshold !== threshold ||
        !Number.isSafeInteger(row.ms) || row.ms < 1 || !Number.isSafeInteger(row.compiled) || row.compiled < 0)
      throw Error("Unexpected row " + i);
  });
  return names.map(name => rows.filter(r => r.name === name));
}

export function compareRegisters(rows, kind) {
  return pairedRuns(rows, kind, true).map(([a,b,c,d]) => {
    const samples = [a,b,c,d];
    for (const r of samples) {
      if (!Number.isFinite(r.busy) || r.busy<0 || r.busy>100 ||
          (r.cpuMs!==undefined && (!Number.isSafeInteger(r.cpuMs) || r.cpuMs<0)))
        throw Error("Invalid CPU measurement");
    }
    return { name:a.name, stockMs:a.ms, narrowMs:b.ms, reverseStockMs:d.ms,
      reverseNarrowMs:c.ms, reverseStockCpuMs:d.cpuMs, reverseNarrowCpuMs:c.cpuMs,
      maxBusy:Math.max(...samples.map(r=>r.busy)) };
  });
}

export function compareThresholds(rows, kind) {
  return pairedRuns(rows, kind, false).map(([base, candidate, reverseCandidate, reverseBase]) => {
    const name = base.name;
    // Keep pairs separate. The host was busier during the reverse control.
    return { name, stockMs:base.ms, deferredMs:candidate.ms, reverseStockMs:reverseBase.ms,
      reverseDeferredMs:reverseCandidate.ms, stockCompiles:base.compiled, deferredCompiles:candidate.compiled };
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const registers = process.argv.includes("--registers");
  const prefix = registers ? "arm-registers-" : "arm-threshold-";
  const compare = registers ? compareRegisters : compareThresholds;
  for (const kind of ["apps","agents"]) {
    const name = prefix + kind + ".jsonl";
    const file = registers && process.argv[3] ? resolve(process.argv[3],name) :
      new URL("../docs/" + name, import.meta.url);
    console.table(compare(readFileSync(file,"utf8").trim().split("\n").map(JSON.parse), kind));
  }
}
