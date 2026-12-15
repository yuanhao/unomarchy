// Render directly in GitHub. No server, credentials or benchmark VM needed.
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {inputLoad} from "./input-load-summary.mjs";
import {summarizeClock} from "./decode-summary.mjs";
import {hostTier} from "./host-tier-summary.mjs";

const read=name=>readFileSync(new URL("../docs/benchmarks/"+name+".jsonl",import.meta.url),"utf8")
  .trim().split("\n").map(line=>JSON.parse(line));
export function dashboard(){
  const rows=inputLoad(read("input-load"));
  const sweep=inputLoad(read("input-sweep"),"sweep");
  const burst=inputLoad(read("input-burst"),"burst");
  const keys=summarizeClock("keys",read("decode-clock-keys"));
  const pi=summarizeClock("pi",read("decode-clock-pi"));
  const browser=hostTier("keys",read("host-tier-keys"));
  const tasks=hostTier("pi",read("host-tier-pi"));
  const table=(title,series)=>[
    "### "+title,"",
    "| Hash jobs | Foot p50 | Foot p95 | Chromium p50 | Chromium p95 | SHA-256 MiB/s |",
    "| ---: | ---: | ---: | ---: | ---: | ---: |",
    ...series.map(r=>`| ${r.workers} | ${r.foot.p50} | ${r.foot.p95} | ${r.chromium.p50} | ${r.chromium.p95} | ${r.mibPerSec||"—"} |`),
    "",
  ];
  const lines=[
    "# Runtime measurements",
    "",
    "[Optimization plan](performance-roadmap.md) · [Typing method](input-load.md) · [Engine method](arm-decode-time.md)",
    "",
    "Generated from the checked-in JSONL files with `node tools/performance-dashboard.mjs`. Times in milliseconds on Apple M2. Each section uses a separate workload.",
    "",
    "## Typing under load",
    "",
    "Each row pools 96 keys per application over four boots. Lower latency is better. Higher background throughput is better. The idle run has no hashing jobs.",
    "",
    ...table("First comparison",rows),
    ...table("Follow-up with reversed load order",sweep),
    "### Four jobs with pauses between typing bursts","",
    "| Scheduling | Foot p50 | Foot p95 | Chromium p50 | Chromium p95 | SHA-256 MiB/s |",
    "| --- | ---: | ---: | ---: | ---: | ---: |",
    ...burst.map(r=>`| ${r.adaptive?"Yield during input":"Steady"} | ${r.foot.p50} | ${r.foot.p95} | ${r.chromium.p50} | ${r.chromium.p95} | ${r.mibPerSec} |`),
    "",
    "## ARM64 decode cost",
    "",
    "Estimated share of process CPU in two separate sampling campaigns. Repeated decoding is included in all decoding.",
    "",
    "| Probe | Repeat 1/64 | Repeat 1/256 | All 1/64 | All 1/256 |",
    "| --- | ---: | ---: | ---: | ---: |",
  ];
  for(const [label,data,name] of [["Chromium search",keys,"guest"],["Slowest quarter",keys,"slowestGuestQuartile"],["Pi tasks",pi,"allTasks"]]){
    const a=data[64][name],b=data[256][name];
    lines.push(`| ${label} | ${a.repeatPct}% | ${b.repeatPct}% | ${a.allDecodePct}% | ${b.allDecodePct}% |`);
  }
  lines.push("","## Host Wasm optimization","","Median of two boot medians for each Node setting. A positive change means more time.","",
    "| Probe | Default | Earlier | Time change |","| --- | ---: | ---: | ---: |");
  for(const [name,r] of [["Chromium search",browser.guest],["Cached worker control",browser.worker],["Pi task sequence",tasks.tasks]])
    lines.push(`| ${name} | ${r.stock.toFixed(2)} | ${r.early.toFixed(2)} | ${r.pct>0?"+":""}${r.pct}% |`);
  return lines.join("\n")+"\n";
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)process.stdout.write(dashboard());
