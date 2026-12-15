import {liveHeat,heatDelta} from "../live-heat.mjs";
import {sampleExecution,samplingOptions,tierSnapshot,tierDelta} from "../runtime-tiers.mjs";
import {launchPrefix,runtimeDelta} from "../affinity.mjs";
import {createKernel} from "unkernel/node";
import {createHeadless} from "wland/headless";
import {Worker} from "node:worker_threads";
import {resolve} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {serve,server} from "./trial.mjs";
import {makeRows,fuzzy} from "./task.mjs";

async function page(expected){
  const list=document.querySelector("ol"),input=document.querySelector("input");
  const rows=makeRows(16000);
  document.cookie="trial=dummy; SameSite=Strict";
  localStorage.trial="local-dummy";
  sessionStorage.trial="session-dummy";
  const socket=new WebSocket("ws://127.0.0.1:8765/query");
  await new Promise((ok,no)=>{socket.onopen=ok;socket.onerror=no});
  const call=(op,seed)=>new Promise((ok,no)=>{
    socket.onmessage=e=>ok(JSON.parse(e.data));
    socket.onclose=no;
    socket.send(JSON.stringify({op,size:rows.length,seed,heavy:true,rows:op==="prime"?rows:undefined}));
  });
  const samples=[];
  let pending=false;
  async function update(host,seed,index){
    const t=performance.now();
    const result=host?await call(index?"cached":"prime",seed):fuzzy(rows,seed);
    const ms=performance.now()-t;
    if(JSON.stringify(result)!==JSON.stringify(expected[seed]))throw Error("ranking");
    if(document.cookie!=="trial=dummy"||sessionStorage.trial!=="session-dummy"||localStorage.trial!=="local-dummy")
      throw Error("state");
    result.forEach((s,i)=>{
      const li=list.children[i]||list.appendChild(document.createElement("li"));
      li.textContent=s;
    });
    if(index)samples.push({host,seed,computeMs:Math.round(ms)});
    document.body.style.backgroundColor="rgb("+(30+index*8)+",149,87)";
  }
  await update(false,0,0);
  await update(true,0,0);
  input.oninput=async()=>{
    try{
      if(pending)throw Error("overlap");
      pending=true;
      const i=samples.length;
      await update(input.value.endsWith("h"),1+Math.floor(i/2),i+1);
      pending=false;
      if(samples.length===24)await fetch("/report",{method:"POST",body:JSON.stringify(samples)});
    }catch(e){document.title="FAIL "+e.message}
  };
  input.focus();
  document.title="Ready for keys";
}

const mask=process.env.UNO_LAB_AFFINITY;
const prefix=launchPrefix(mask);
const heatMode=process.env.UNO_LAB_HEAT;
if(heatMode&&(mask!=="all"||sampleExecution||globalThis.unoMarkJit||process.env.UNO_ENGINE))throw Error("Heat trial requires standalone all-CPU control");
const heat=heatMode?await liveHeat(heatMode):null;
const vm=await createKernel({...(heat?{kernel:heat.kernel}:{}),...samplingOptions,worker:true,shm:true,cpus:4,memoryMiB:2048,distro:resolve("arch-next.erofs")});
const worker=new Worker(new URL("./worker.mjs",import.meta.url));
let wl,change=0,error;
async function sh(cmd,input){
  const r=await vm.exec("bash",["-ec","cd /tmp; export XDG_RUNTIME_DIR=/tmp/xdg WAYLAND_DISPLAY=wayland-0; "+cmd],
    {input,signal:AbortSignal.timeout(60000)});
  if(r.exitCode!==0)throw Error(String(r.stderr).slice(-200));
  return String(r.stdout);
}
async function until(fn,timeout=5000){
  const start=performance.now();
  while(!fn()){
    if(error)throw error;
    if(performance.now()-start>timeout||wl.windows().some(w=>w.title.startsWith("FAIL")))
      throw Error(JSON.stringify(wl.windows().map(w=>w.title))+" "+await sh("tail -c 170 app.log;tail -c 140 gate.log"));
    await delay(2);
  }
}
try{
  vm.vsock.listen(5070,conn=>serve(conn,worker).catch(e=>{error=e}));
  wl=await createHeadless({link:vm.vsock.listen(1023),width:1024,height:768,decorations:"server",
    buffers:{open:h=>vm.shm.openId(h.id),view:(f,off,len)=>f.inPlace?f.views(off,len):null,
      read:async(f,off,dst)=>dst.set(await f.read(off,dst.length)),close:f=>void f.close()},
    onEvent:e=>{if(e.type==="commit")change++}});
  const expected=Array.from({length:13},(_,i)=>fuzzy(makeRows(16000),i));
  await sh("mkdir -m700 xdg;cat >index.html",'<meta charset=utf-8><input autofocus><ol></ol><script>'+makeRows+';'+fuzzy+';('+page+')('+JSON.stringify(expected)+').catch(e=>document.title="FAIL "+e.message)</script>');
  await sh("cat >gate.py",server);
  await sh(`/usr/lib/kw/bin/wland true >/tmp/wl.log 2>&1
python3 gate.py </dev/null >gate.log 2>&1 &
until test -e ready;do sleep .1;done
${prefix}chromium --ozone-platform=wayland --disable-background-networking --disable-gpu --password-store=basic --user-data-dir=/tmp/test-profile --app=http://127.0.0.1:8765/ </dev/null >app.log 2>&1 &`);
  const target=()=>wl.windows().find(w=>w.title.includes("Ready for keys"));
  await until(target,90000);
  const win=target();
  wl.focus(win);
  let seen=-1;
  function painted(index){
    if(change===seen)return false;
    seen=change;
    const {width,height,data}=wl.screenshot({window:win});
    const p=(Math.floor(height*.75)*width+Math.floor(width*.75))*4;
    return data[p]===30+index*8&&data[p+1]===149&&data[p+2]===87;
  }
  await until(()=>painted(0));
  const begin=heat?.snapshot?.();
  const snapshot=sampleExecution&&await tierSnapshot(vm);
  globalThis.unoMarkJit?.("keys",vm.stats().jit.compiled);
  const times=[],before=mask&&vm.stats().jit,cpu=mask&&process.cpuUsage();
  for(let i=0;i<24;i++){
    await delay(60);
    const host=(i%2===0)!==(Math.floor(i/2)%2===0)!==process.argv.includes("--reverse");
    const probe=heatMode?.endsWith("clock")&&heat.snapshot();
    const usage=probe&&process.cpuUsage();
    const start=performance.now();
    wl.press(host?"KeyH":"KeyL");
    await until(()=>painted(i+1));
    const sample={host,ms:Math.round(performance.now()-start)};
    if(probe){
      const {user,system}=process.cpuUsage(usage);
      Object.assign(sample,{cpuUs:user+system,clock:heatDelta(probe,heat.snapshot())});
    }
    times.push(sample);
  }
  globalThis.unoMarkJit?.("end",vm.stats().jit.compiled);
  const counters=begin?heatDelta(begin,heat.snapshot()):undefined;
  if(snapshot)console.error(JSON.stringify(tierDelta(snapshot,await tierSnapshot(vm))));
  const used=mask&&process.cpuUsage(cpu);
  const jit=mask&&runtimeDelta(vm,before);
  const samples=JSON.parse(await sh("until test -e report;do sleep .05;done;cat report"));
  if(samples.length!==24||samples.some((s,i)=>s.host!==times[i].host))throw Error("wrong inputs");
  const data=samples.map((s,i)=>({...s,...times[i]}));
  console.log(JSON.stringify(mask?{mask,heatMode,counters,...jit,cpuMs:Math.round((used.user+used.system)/1000),data}:data));
}finally{heat?.close?.();wl?.dispose();await worker.terminate();await vm.stop()}
