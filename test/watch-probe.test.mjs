import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const src = readFileSync("tools/watch-probe.mjs","utf8").replace("VIDEO_ID_HERE","abcdefghijk");
const query = "?keep=0&warm=0&idle=0&native=0";
const location = {hostname:"127.0.0.1",pathname:"/watch-probe",search:query};

test("watch trial refuses permanent or non-local sessions",async()=>{
  for (const change of [{search:""},{search:query.replace("keep=0","keep=1")},{pathname:"/desktop"},{hostname:"example.com"}])
    await runInNewContext(src,{location:{...location,...change},URLSearchParams});
});
test("missing counters never shift adjacent fields in a watch sample",async()=>{
  let t=0, url;
  const rows=[];
  const window={readyMs:7000,detach:cmd=>{url=cmd},gpuStat:{commits:12},
    sh:async()=>"available 524288\ntotal 234\nidle 91\noom 0\n",
    vm:{stats:()=>({cpus:4,net:{tcpOpened:3,udpOpened:0},jit:{compileMs:122}})}};
  await runInNewContext(src,{window,location,URLSearchParams,
    performance:{now:()=>t},devicePixelRatio:2,
    document:{createElement:()=>({style:{}}),body:{append(){}},hidden:false},
    console:{log:s=>rows.push(JSON.parse(s.slice(6)))},
    setInterval(){},clearInterval(){},setTimeout(fn,ms){t+=ms;fn()}});
  assert.equal(url,"chromium https://www.youtube.com/watch?v=abcdefghijk");
  assert.equal(rows.length,36);
  assert.equal(rows[0].available,524288);
  assert.equal(rows[0].oom,0);
  assert.equal(rows[0].rx,undefined);
});

test("watch profile separates guest and host counters and preserves oom label",async()=>{
  let t=0, url, panel={style:{}}, uploaded=false;
  const rows=[];
  const window={readyMs:7000,detach:cmd=>{url=cmd},gpuStat:{commits:12},
    sh:async cmd=>{
      if (cmd.startsWith("printf")) {uploaded=true;return "";}
      return 'available 524288\ntotal 234\nidle 91\noom 0\n{"ms":4500,"TaskDuration":1.25}';
    },
    vm:{stats:()=>({cpus:4,net:{tcpOpened:3,udpOpened:0},jit:{compileMs:122}})}};
  await runInNewContext(src.replace("METRICS_PY_BASE64","YQ=="),{window,location:{...location,search:query+"&renderer=1&soak=1&media=1"},URLSearchParams,
    performance:{now:()=>t},devicePixelRatio:2,
    document:{createElement:()=>panel,body:{append(){}},hidden:false},
    console:{log:s=>rows.push(JSON.parse(s.slice(6)))},
    setInterval(){},clearInterval(){},setTimeout(fn,ms){t+=ms;fn()}});
  assert.ok(uploaded);
  assert.match(url,/^python3 \/tmp\/watch-metrics.py https:\/\/www.youtube.com/);
  assert.ok(url.endsWith(" --media"));
  assert.equal(rows.length,360);
  assert.equal(rows.at(-1).health.unchangedMs,1795000);
  assert.equal(rows[0].renderer.TaskDuration,1.25);
  assert.equal(rows.at(-1).health.advances,1);
  assert.equal(JSON.parse(panel.textContent).oom,0);
});

test("renderer interval analysis excludes counter resets and missing samples",async()=>{
  const {segments}=await import("../tools/renderer-summary.mjs");
  const csv=readFileSync("docs/renderer-startup.csv","utf8");
  const [a,b,...rest]=segments(csv);
  assert.equal(rest.length,0);
  assert.equal(a.start,11718);
  assert.equal(b.start,35795);
  assert.equal((a.script_s+b.script_s).toFixed(2),"49.02");
  assert.equal((a.task_s+b.task_s).toFixed(2),"77.28");
  assert.throws(()=>segments(csv.replace("2.0317,","NaN,")),/Missing/);
});

test("watch trial cannot report or overwrite an active desktop's crash marker",()=>{
  const fast=readFileSync("site/fast.mjs","utf8");
  const code=fast.slice(fast.indexOf("const trail ="), fast.indexOf("window.lastStop ="));
  const trail=runInNewContext(code+"\ntrail",{location});
  assert.equal(trail.stop,null);
  assert.equal(trail.text,"");
  trail.at("desktop ready");
});

test("watch log export selects numeric counters and rejects mixed runs",async()=>{
  const {startupCsv,segments}=await import("../tools/renderer-summary.mjs");
  const sample=ms=>"WATCH "+JSON.stringify({ms,available:500,rx:"private",renderer:{
    ms,Nodes:150,TaskDuration:ms/1000,ScriptDuration:ms/2000,V8CompileDuration:0,
    RecalcStyleDuration:0,LayoutDuration:0,TaskOtherDuration:0,ThreadTime:0,extra:"private"}});
  const csv=startupCsv(["private","WATCH {\"ms\":1}",sample(1000),sample(2000)].join("\n"));
  assert.ok(!csv.includes("private"));
  assert.equal(segments(csv)[0].script_pct,50);
  assert.throws(()=>startupCsv(sample(1000)+"\n"+sample(100)),/order/);
  assert.throws(()=>startupCsv("other"),/No WATCH/);
});
