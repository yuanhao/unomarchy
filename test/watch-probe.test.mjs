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
