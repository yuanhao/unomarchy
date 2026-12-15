// Disposable, network-free input to compositor probe. No desktop profile.
import {createKernel} from "unkernel/node";
import {createHeadless} from "wland/headless";
import {resolve} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
const reverse=process.argv.includes("--reverse");
const burst=process.argv.includes("--burst");
let helper,hint=false,previous=-Infinity,writeError;
const vm=await createKernel({worker:true,shm:true,cpus:4,memoryMiB:2048,distro:resolve("arch-next.erofs")});
let wl,target,last=0;
const sequence={foot:0,chromium:0};
async function sh(cmd,input){
  const r=await vm.exec("bash",["-ec","cd /tmp; export XDG_RUNTIME_DIR=/tmp/xdg WAYLAND_DISPLAY=wayland-0; "+cmd],
    {input,signal:AbortSignal.timeout(60000)});
  if(r.exitCode!==0)throw Error(String(r.stderr).slice(-200));
  return String(r.stdout).trim();
}
async function waitFor(fn,timeout=5000){
  const start=performance.now();
  while(!fn()){
    if(performance.now()-start>timeout)throw Error("Timed out "+JSON.stringify(wl.windows().map(w=>[w.title,w.appId]))+" "+await sh("tail -c 150 term.log;tail -c 150 app.log"));
    await delay(2);
  }
}
function marker(i){
  const {width,data}=wl.screenshot({window:target});
  const p=(width*96+96)*4;
  return data[p]===30+i%200&&data[p+1]===149&&data[p+2]===87;
}
async function key(app){
  const i=++sequence[app],start=performance.now();
  let seen=last,check=0,commits=0,commit;
  wl.press("KeyA");
  // Send only a constant activity pulse, after delivery. Never send typed data.
  if(hint&&start-previous>=65){
    previous=start;
    helper.write(".").catch(e=>{writeError=e});
  }
  await waitFor(()=>{
    if(seen===last)return false;
    seen=last;commits++;
    const t=performance.now(),ok=marker(i);
    check+=performance.now()-t;
    if(ok)commit=seen-start;
    return ok;
  });
  const ms=performance.now()-start;
  return [ms,commit,check,commits].map(n=>+n.toFixed(2));
}
try{
  wl=await createHeadless({link:vm.vsock.listen(1023),width:1024,height:768,decorations:"server",
    buffers:{open:h=>vm.shm.openId(h.id),view:(f,off,len)=>f.inPlace?f.views(off,len):null,
      read:async(f,off,dst)=>dst.set(await f.read(off,dst.length)),close:f=>void f.close()},
    onEvent:e=>{if(e.type==="commit"&&e.conn===target?.conn&&e.root===target?.surface)last=performance.now()}});
  await sh("mkdir -m700 xdg;cat >term.py",String.raw`import os,tty
tty.setraw(0)
n=0
while True:
    os.write(1, ('\033[?25l\033[48;2;%d;149;87m'%(30+n%200)+''.join('\033[%d;1H'%r+' '*24 for r in range(1,11))+'\033[0m').encode())
    assert os.read(0,1)==b'a'
    n+=1`);
  await sh("cat >load.py",`import hashlib,time,sys,pathlib
p=pathlib.Path
data=bytes(262144)
expected=hashlib.sha256(data).digest()
n=0
p('ready'+sys.argv[1]).touch()
while not p('go').exists():time.sleep(.01)
start=time.monotonic()
while not p('stop').exists():
    if len(sys.argv)>2 and sys.argv[1] in ('3','4') and p('yielding').exists():
        time.sleep(.005)
        continue
    assert hashlib.sha256(data).digest()==expected
    n+=1
p('result'+sys.argv[1]).write_text(str(.25*n/(time.monotonic()-start)))`);
  await sh("cat >index.html",`<!doctype html><title>Input probe</title>
<input autofocus><div style="width:160px;height:120px;background:rgb(30,149,87)"></div>
<script>document.querySelector("input").oninput=e=>{
  if(!/^a+$/.test(e.target.value))throw Error("wrong input");
  document.querySelector("div").style.backgroundColor="rgb("+(30+e.target.value.length%200)+",149,87)";
}</script>`);
  await sh(`/usr/lib/kw/bin/wland true >/tmp/wl.log 2>&1
foot -T TermProbe -e python3 /tmp/term.py </dev/null >term.log 2>&1 &
chromium --ozone-platform=wayland --disable-background-networking --disable-gpu --password-store=basic --user-data-dir=/tmp/test-profile --app=file:///tmp/index.html </dev/null >app.log 2>&1 &`);
  const find=app=>wl.windows().find(w=>w.title.includes(app==="foot"?"TermProbe":"Input probe"));
  await waitFor(()=>find("foot")&&find("chromium"),90000);
  const sweep=process.argv.includes("--sweep");
  if(burst){
    // Expire the hint even if the host stops sending. Only owned, disposable
    // batch workers observe it. No signals or renicing of other applications.
    await sh("cat >hint.py",`import os,select,pathlib
flag=pathlib.Path("yielding")
pathlib.Path("listening").touch()
while True:
    if select.select([0],[],[],.16)[0]:
        if not os.read(0,4096): break
        flag.touch()
        pathlib.Path("observed").touch()
    else:flag.unlink(missing_ok=True)
flag.unlink(missing_ok=True)`);
    helper=await vm.spawn("bash",["-ec","cd /tmp; stty raw -echo; exec python3 hint.py"]);
    helper.ended.catch(e=>{writeError=e});
    await sh("until test -e listening;do sleep .05;done");
  }
  const order=burst?[4,4]:sweep?(reverse?[4,2,1,0]:[0,1,2,4]):(reverse?[0,3,4]:[0,4,3]);
  for(const [index,workers] of order.entries()){
    const adaptive=burst&&((index===1)!==reverse);
    if(burst)await sh("until ! test -e yielding;do sleep .05;done");
    hint=adaptive;
    if(workers)await sh(`rm -f go stop ready[1-4] result[1-4]
for i in {1..${workers}}; do python3 load.py $i ${adaptive?"yield":""} </dev/null >load$i.log 2>&1 & done
until [ "$(ls ready? 2>/dev/null |wc -l)" = ${workers} ]; do sleep .05;done
touch go`);
    await delay(700);
    const apps={};
    for(const app of reverse?["chromium","foot"]:["foot","chromium"]){
      target=find(app);
      wl.focus(target);
      await delay(300);
      await waitFor(()=>marker(sequence[app]));
      for(let j=0;j<4;j++)await key(app);
      const samples=[],cpu=process.cpuUsage();
      for(let j=0;j<24;j++){
        if(burst&&j%8===0)await delay(1200);
        await delay(25+j*17%19);
        samples.push(await key(app));
      }
      const {user,system}=process.cpuUsage(cpu);
      apps[app]={samples,cpuMs:Math.round((user+system)/1000)};
    }
    const mibPerSec=workers?Number(await sh(`touch stop
until [ "$(cat result? 2>/dev/null|wc -c)" -gt 0 ] && [ "$(find . -maxdepth 1 -name 'result?' -size +0c|wc -l)" = ${workers} ]; do sleep .05;done
awk '{s+=$1}END{print s}' result?`)):0;
    if(workers&&!(mibPerSec>0))throw Error("No background progress");
    if(writeError)throw writeError;
    if(adaptive)await sh("test -e observed; until ! test -e yielding;do sleep .05;done");
    console.log(JSON.stringify({reverse,workers,mibPerSec,...(burst?{adaptive}:{}),...apps}));
  }
}finally{wl?.dispose();await vm.stop()}
