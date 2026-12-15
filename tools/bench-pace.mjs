// Disposable, network-free input to compositor probe. No desktop profile.
import {quietGate,readFonts} from "../site/fast-runtime.mjs";
import {desktopFilters} from "../site/fast-filters.mjs";
import {createKernel} from "unkernel/node";
import {createHeadless} from "wland/headless";
import {resolve} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
const reverse=process.argv.includes("--reverse");
const soak=process.argv.includes("--soak");
const vm=await createKernel({...(soak?{commands:desktopFilters()}:{}),worker:true,shm:true,cpus:4,memoryMiB:2048,distro:resolve("arch-next.erofs")});
let wl,target,last=0;
const gate=quietGate();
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
  gate.pulse();
  wl.press("KeyA");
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
  // Optional post-boot metadata and secondary fonts, initiated during typing.
  // Run the same amount of work in each condition. Keep the two apps open.
  const paths=["TTF/JetBrainsMonoNerdFont-Bold.ttf","TTF/JetBrainsMonoNerdFont-SemiBold.ttf",
    "liberation/LiberationSans-Regular.ttf","liberation/LiberationSans-Bold.ttf"].map(p=>"/usr/share/fonts/"+p);
  const versions=()=>sh("/usr/share/omarchy/bin/omarchy-launch-versions");
  const expected=await versions();
  if(!expected)throw Error("Missing launcher versions");
  const work=async()=>{
    const [text,fonts]=await Promise.all([versions(),readFonts(vm,paths)]);
    if(text!==expected||fonts[paths[0]]?.length!==2575364)throw Error("Changed background results");
  };
  await work();
  if(soak){
    // One uninterrupted guest. Run an interaction burst every 30 seconds for
    // two hours, including a final check at the end of the observation window.
    await sh("head -c 1048576 /dev/urandom > source");
    const start=performance.now();
    for(let i=0;i<=240;i++){
      await delay(Math.max(0,start+i*30000-performance.now()));
      const result={cycle:i,elapsedMs:Math.round(performance.now()-start)};
      for(const app of ["foot","chromium"]){
        target=find(app);
        if(!target)throw Error("Lost "+app);
        wl.focus(target);
        await delay(250);
        await waitFor(()=>marker(sequence[app]));
        const job=app==="foot"?work():sh("set -o pipefail; uno-gzip < source > archive && gzip -dc archive | cmp - source && uno-gzip -d < archive | cmp - source");
        const typing=async()=>{
          const ms=[];
          for(let j=0;j<5;j++){await delay(35);ms.push((await key(app))[0]);}
          return ms;
        };
        [result[app]]=await Promise.all([typing(),job]);
      }
      result.rssMiB=Math.round(process.memoryUsage.rss()/1048576);
      console.log(JSON.stringify(result));
    }
  }else for(const app of reverse?["chromium","foot"]:["foot","chromium"]){
    target=find(app);
    wl.focus(target);
    await delay(300);
    await waitFor(()=>marker(sequence[app]));
    for(let i=0;i<5;i++)await key(app);
    for(let pair=0;pair<4;pair++)for(const paced of (Boolean(pair%2)!==reverse?[true,false]:[false,true])){
      await delay(300);
      const samples=[await key(app)];
      const start=performance.now();
      let launched;
      const task=new Promise((resolve,reject)=>{
        const run=()=>{launched=performance.now();work().then(()=>resolve(performance.now()),reject);};
        if(paced)gate.run(run);else run();
      });
      for(let j=0;j<10;j++){
        await delay(28+j*13%19);
        samples.push(await key(app));
      }
      const end=await task;
      console.log(JSON.stringify({app,reverse,pair,paced,samples,delayMs:Math.round(launched-start),
        serviceMs:Math.round(end-launched),totalMs:Math.round(end-start)}));
    }
  }
}finally{wl?.dispose();await vm.stop()}
