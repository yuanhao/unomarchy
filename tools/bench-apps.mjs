// Disposable arch-next VM. Time, profile and count in separate processes.
import {vectorKernel} from "./arm-vector.mjs";
import {thresholdKernel} from "./arm-threshold.mjs";
import {createKernel} from "unkernel/node";
import {resolve} from "node:path";
import {countedKernel,handlers} from "./dispatch-counters.mjs";
import {workload,reference} from "./v8-workload.mjs";
import {cpus} from "node:os";
import {hostBusyPercent} from "./cpu-sweep.mjs";

const mode=process.argv[2]??"time";
if(!["time","profile","counts"].includes(mode)) throw Error("Use time, profile or counts");
const cost=process.argv.includes("--late")?"late":"auto";
for(const k of ["KW_JIT_CHAIN","KW_JIT_COST","KW_JIT_V2","KW_JIT_TAIL"]) delete process.env[k];
if(cost==="late") process.env.KW_JIT_COST="2";
const reverse=process.argv.includes("--reverse");
const counters=new Map();
const threshold=Number(process.env.ARM_THRESHOLD ?? 131072);
let bus,kernel;
if(process.env.ARM_THRESHOLD!==undefined){
  if(mode==="counts") throw Error("Use an unmodified kernel for counts");
  kernel=await thresholdKernel(threshold);
}
const vector=process.argv.includes("--vector");
if(vector){
  if(kernel || mode==="counts") throw Error("Run the vector variant separately");
  kernel=await vectorKernel();
}
if(mode==="counts"){
  bus=new BroadcastChannel(process.env.UNO_PAIRS=crypto.randomUUID());
  bus.onmessage=({data})=>counters.set(data.id,new BigUint64Array(data.buffer,0,257));
  kernel=Uint8Array.from(await countedKernel({vector:true}));
}
const vm=await createKernel({kernel,distro:resolve("arch-next.erofs"),worker:true,shm:true,cpus:4,memoryMiB:2048,
  profile:mode==="profile"?{insns:500000}:undefined});
async function sh(cmd,input){
  const r=await vm.exec("bash",["-ec","set -o pipefail; export XDG_RUNTIME_DIR=/tmp/xdg LC_ALL=C; cd /tmp; "+cmd],
    {input,signal:AbortSignal.timeout(120000)});
  if(r.exitCode) throw Error(String(r.stderr).slice(-600)+" "+cmd.slice(0,120));
  return String(r.stdout).trim();
}
function snapshot(){
  if(counters.size!==4) throw Error("Run counts with --import ./tools/pair-worker.mjs");
  const values=Array(257).fill(0);
  for(const mem of counters.values()) for(let i=0;i<257;i++) values[i]+=Number(Atomics.load(mem,i));
  return values;
}
async function phase(name,cmd,expected){
  const before=mode==="profile"?await vm.profile():bus?snapshot():null;
  const host=cpus(),a=vm.stats().jit,start=performance.now();
  const out=await sh(cmd);
  const ms=Math.round(performance.now()-start),b=vm.stats().jit;
  if(out!==String(expected)) throw Error(name+" got "+out.slice(-200)+" expected "+expected);
  if(b.failed!==a.failed||b.refused!==a.refused) throw Error("Translation failure");
  const row={mode,cost,reverse,name,threshold};
  if(vector) row.vector=true;
  if(bus){
    const ops=snapshot().map((n,i)=>n-before[i]);
    row.ops=Object.fromEntries(handlers.map((h,i)=>[h,ops[i]]));
    row.vectorAddSub=ops[256];
    row.slowLoads=ops.slice(128,256).reduce((a,b)=>a+b,0);
  } else if(before){
    const after=await vm.profile();
    row.totals=Object.fromEntries(Object.keys(after.totals).map(k=>[k,after.totals[k]-before.totals[k]]));
    row.tiers={};
    for(const [snap,sign] of [[before,-1],[after,1]]) for(const sample of snap.rows)
      for(const [tier,n] of Object.entries(sample.tiers??{})) row.tiers[tier]=(row.tiers[tier]??0)+sign*n;
  } else Object.assign(row,{ms,busy:hostBusyPercent(host,cpus()),compiled:b.compiled-a.compiled,compileMs:Math.round(b.compileMs-a.compileMs)});
  console.log(JSON.stringify(row));
}

try{
  await sh(`mkdir -m700 xdg corpus
sed -i '/^--password-store=/d' ~/.config/chromium-flags.conf
echo --password-store=basic >> ~/.config/chromium-flags.conf
git init -q corpus
python3 - <<'PY'
from pathlib import Path
for i in range(64):
    Path(f"corpus/{i:02}.txt").write_text("".join(f"row {j} key{i} value{j%32}\\n" for j in range(1024)))
PY
git -C corpus add .
cat corpus/*.txt >rows
cat >index.html`,`<script>const run=${workload.toString()};
fetch("/gate").then(async r=>{await r.text(); for(let i=0;i<3;i++){
  const result=run();if(result.check!==${reference}) throw Error("checksum");
  await fetch("/ok"+i);
}})</script>`);
  const jobs=[
    ["shell-sort","awk '{print $4}' rows | sort | uniq -c | awk '$1==2048 {n++} END{print n}'",32],
    ["git-search","git -C corpus grep -h -F 'value17' -- '*.txt' | wc -l",2048],
    ["vim-edit",`vim -Nu NONE -i NONE -n -es rows -c '%s/value17$/edited/g' -c 'w! edited' -c 'qa!' && grep -c 'edited$' edited`,2048],
    ["sqlite",`sqlite3 :memory: 'CREATE TABLE t AS WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<50000) SELECT i,i%100 AS k FROM n; CREATE INDEX idx ON t(k); SELECT sum(i) FROM t WHERE k=0;'`,12525000],
    ["python","python3 -c 'print(sum((i*37)^i for i in range(200000)))'",739441442944],
    ["gzip","gzip -c rows | gzip -dc | cmp - rows && echo ok","ok"],
    ["image",`convert -size 1024x768 gradient: -blur 0x2 -resize 512x384 -format '%wx%h' info: 2>/tmp/image.log`,"512x384"]
  ];
  if(reverse) jobs.reverse();
  for(const job of jobs) await phase(...job);
  await sh("cat >gate.py",`from http.server import HTTPServer,SimpleHTTPRequestHandler
from pathlib import Path
import time
class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path == '/':
            return super().do_GET()
        if self.path == '/gate':
            Path('ready').touch()
            while not Path('go').exists(): time.sleep(.01)
        elif self.path in ('/ok0','/ok1','/ok2'):
            Path(self.path[1:]).touch()
        self.send_response(204)
        self.end_headers()
server=HTTPServer(('127.0.0.1',8765),Handler)
Path('listening').touch()
server.serve_forever()`);
  const wait=file=>`for i in {1..1000}; do if test -f ${file}; then break; fi; sleep .05; done; test -f ${file}`;
  await sh("python3 gate.py </dev/null >/tmp/gate.log 2>&1 & "+wait("listening"));
  await phase("chromium-start","chromium --headless=new --user-data-dir=/tmp/app http://127.0.0.1:8765/ </dev/null >/tmp/chrome.log 2>&1 & "+wait("ready"),"");
  await phase("chromium-script","touch go; "+wait("ok2")+"; test -f ok0 && test -f ok1","");
}finally{bus?.close();vm.stop();}
