import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const stock = 131072, deferred = 524288;
const apps = ["shell-sort","git-search","vim-edit","sqlite","python","gzip","image","chromium-start","chromium-script"];
const agents = ["yoyo","codex","pi","claude","opencode"];

export function compareThresholds(rows, kind) {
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
      row.version === rows.find(r => r.name === expected).version && !!row.version && !row.totals;
    if (!valid || row.name !== expected || row.threshold !== [stock,deferred,deferred,stock][run] ||
        !Number.isSafeInteger(row.ms) || row.ms < 1 || !Number.isSafeInteger(row.compiled) || row.compiled < 0)
      throw Error("Unexpected row " + i);
  });
  return names.map(name => {
    const group = rows.filter(r => r.name === name);
    const [base, candidate, reverseCandidate, reverseBase] = group;
    // Keep pairs separate. The host was busier during the reverse control.
    return { name, stockMs:base.ms, deferredMs:candidate.ms, reverseStockMs:reverseBase.ms,
      reverseDeferredMs:reverseCandidate.ms, stockCompiles:base.compiled, deferredCompiles:candidate.compiled };
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const kind of ["apps","agents"]) {
    const file = new URL("../docs/arm-threshold-" + kind + ".jsonl", import.meta.url);
    console.table(compareThresholds(readFileSync(file,"utf8").trim().split("\n").map(JSON.parse), kind));
  }
}
