// Summarize only measured intervals. Never subtract counters across resets.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const keys = ["task_s","script_s","compile_s","style_s","layout_s","other_s","thread_s"];
export function segments(csv) {
  const [header,...lines] = csv.trim().split(/\r?\n/);
  const fields = header.split(",");
  const result = [];
  let previous;
  for (const line of lines) {
    const values = line.split(",");
    if (values.length!==fields.length) throw Error("Unexpected field count");
    const row = Object.fromEntries(fields.map((f,i)=>[f,values[i]==="" ? null : Number(values[i])]));
    if (row.guest_ms===null) {previous=undefined;continue;}
    if (!["guest_ms",...keys].every(k=>Number.isFinite(row[k]))) throw Error("Missing renderer counter");
    if (!previous || row.guest_ms<previous.guest_ms || keys.some(k=>row[k]<previous[k])) {
      result.push({start:row.guest_ms,end:row.guest_ms,...Object.fromEntries(keys.map(k=>[k,0]))});
    } else {
      const current=result.at(-1);
      current.end=row.guest_ms;
      for(const key of keys) current[key]+=row[key]-previous[key];
    }
    previous=row;
  }
  return result.map(r=>({...r,elapsed_s:(r.end-r.start)/1000,
    script_pct:r.task_s?100*r.script_s/r.task_s:null}));
}
// Copy WATCH lines from one launch. Emit only numeric fields from the sample.
export function startupCsv(log) {
  const csv = ["host_ms,available_kib,rx_bytes,cpu_pct,commits,guest_ms,nodes,task_s,script_s,compile_s,style_s,layout_s,other_s,thread_s,heap_bytes"];
  let last = -1;
  for (const line of log.split(/\r?\n/)) {
    const prefix = line.indexOf("WATCH {");
    if (prefix === -1) continue;
    const r = JSON.parse(line.slice(prefix+6));
    if (!Number.isFinite(r.ms) || r.ms <= last) throw Error("Use one run in timestamp order");
    last = r.ms;
    const g = r.renderer ?? {};
    const fields = [r.ms,r.available,r.rx,r.cpu,r.commits,g.ms,g.Nodes,g.TaskDuration,
      g.ScriptDuration,g.V8CompileDuration,g.RecalcStyleDuration,g.LayoutDuration,
      g.TaskOtherDuration,g.ThreadTime,g.JSHeapUsedSize];
    csv.push(fields.map(v=>Number.isFinite(v) ? v : "").join(","));
  }
  if (last < 0) throw Error("No WATCH samples");
  return csv.join("\n")+"\n";
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === "--csv") process.stdout.write(startupCsv(readFileSync(0,"utf8")));
  else console.log(JSON.stringify(segments(readFileSync(process.argv[2],"utf8")),null,2));
}
