import {createKernel} from "unkernel/node";
import {createHeadless} from "wland/headless";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {resizeFlow} from "../site/fast-wm.mjs";
const app=process.argv[2]??"foot";
if(!["foot","chromium"].includes(app))throw Error("Unknown app");
let target,flow;
const vm=await createKernel({worker:true,shm:true,cpus:4,memoryMiB:1536,distro:resolve("arch-next.erofs")});
let wl;
const counts={};
const wheel=process.argv.includes("--wheel");
const busy=process.argv.includes("--busy");
const configured=process.argv.includes("--configured");
const instant=configured||process.argv.includes("--instant");
let samples;
const reverse=process.argv.includes("--reverse");
async function sh(cmd){
  const r=await vm.exec("bash",["-ec","export XDG_RUNTIME_DIR=/tmp/xdg WAYLAND_DISPLAY=wayland-0 XDG_SESSION_TYPE=wayland; "+cmd],{signal:AbortSignal.timeout(60000)});
  if(r.exitCode)throw Error(String(r.stderr).slice(-200));
  return String(r.stdout);
}
try{
  wl=await createHeadless({link:vm.vsock.listen(1023),width:1024,height:768,decorations:"server",
    buffers:{open:h=>vm.shm.openId(h.id),view(f,off,len){try{return f.inPlace?f.views(off,len):null}catch{return null}},
      read:async(f,off,dst)=>dst.set(await f.read(off,dst.length)),close:f=>void f.close()},
    onEvent(e){
      if(samples && e.type==="commit" && e.conn===target.conn && e.root===target.surface) samples.push(performance.now());
      if(target && target.conn===e.conn && target.surface===e.surface) flow?.event(e);
      counts[e.type]=(counts[e.type]||0)+1;
      if(e.type==="error")console.error(String(e.message));
    }
  });
  if(configured){
    const script=readFileSync(new URL("../site/guest-fast.sh",import.meta.url),"utf8");
    const flags=script.match(/^if [^\n]*UNOMARCHY_INSTANT_SCROLL.*?^fi$/ms)[0];
    await sh("mkdir -p ~/.config; touch ~/.config/chromium-flags.conf; UNOMARCHY_INSTANT_SCROLL=1; "+flags);
  }
  const launch=app==="foot" ? "/usr/bin/foot -e bash --norc" :
    "chromium --ozone-platform=wayland --user-data-dir=/tmp/test-profile --password-store=basic --disable-gpu " + (instant&&!configured?"--disable-smooth-scrolling ":"")+"file:///tmp/local.html";
  await sh(`mkdir -m700 /tmp/xdg
/usr/lib/kw/bin/wland true >/tmp/wl.log 2>&1
echo '<!doctype html><title>Loading</title><style>body{display:grid;grid-template-columns:repeat(auto-fill,minmax(128px,1fr))}</style><body><script>for(let i=0;i<500;i++){let p=document.createElement("p");p.textContent="Item "+i;document.body.append(p)}if(document.body.scrollHeight>2000)document.title="Resize trial";let timer;addEventListener("scroll",()=>{${busy?'for(let i=0;i<100;i++)document.body.children[i+1].style.color="rgb("+Math.floor(scrollY%200)+",50,90)";':""}clearTimeout(timer);timer=setTimeout(()=>document.title="Position "+scrollY,150)})</script>' >/tmp/local.html
${launch} </dev/null >/tmp/app.log 2>&1 &`);
  async function until(fn,ms=12000){
    const t=performance.now();
    while(!fn()){
      if(performance.now()-t>ms)throw Error("Timed out "+JSON.stringify(wl.windows()).slice(-400)+" "+await sh("tail -c 260 /tmp/app.log"));
      await delay(4);
    }
  }
  await until(()=>wl.windows().some(w=>app==="foot"||w.title.includes("Resize trial")),90000);
  if(configured)await sh("for p in $(pgrep -x chromium); do if grep -azqx -- --disable-smooth-scrolling /proc/$p/cmdline; then exit 0; fi; done; exit 1");
  target=wl.windows().find(w=>app==="foot"||w.title.includes("Resize trial"));
  const at=(w,h)=>{const a=wl.window(target)?.acked;return a?.width===w&&a.height===h};
  const send=(w,h)=>wl.setTiled(target,15,w,h);
  send(720,460);await until(()=>at(720,460));await delay(1000);
  if(wheel){
    wl.pointerMove(360,350);
    await delay(500);
    for(let turn=0;turn<8;turn++){
      const before=wl.window(target).title;
      const cpu=process.cpuUsage(),start=performance.now();
      samples=[];
      for(let i=0;i<12;i++){
        wl.scroll(turn%2?-1:1);
        if(i<11)await delay(Math.max(1,start+(i+1)*40-performance.now()));
      }
      const released=performance.now();
      await until(()=>wl.window(target).title!==before && wl.window(target).title.includes("Position "));
      const quietMs=Math.round(performance.now()-released);
      await delay(Math.max(0,start+1500-performance.now()));
      const used=process.cpuUsage(cpu);
      const y=Number(wl.window(target).title.match(/Position ([0-9.]+)/)?.[1]);
      if(!samples.length||y!==(turn%2?0:1440)||counts.error)throw Error("Missing wheel data");
      console.log(JSON.stringify({turn,instant,busy,y,quietMs,elapsed:Math.round(performance.now()-start),cpuMs:Math.round((used.user+used.system)/1000),
        release:Math.round(released-start),commits:samples.map(t=>Math.round(t-start))}));
      samples=null;
    }
  }else for(let turn=0;turn<5;turn++)for(const paced of ((turn%2===1)!==reverse?[true,false]:[false,true])){
    send(720,460);await until(()=>at(720,460));await delay(350);
    let issued=0;
    const issue=(w,h)=>{issued++;return send(w,h)};
    flow=paced?resizeFlow(issue):null;
    const commits=counts.commit,acks=counts.acked,cpu=process.cpuUsage(),start=performance.now();
    for(let i=1;i<=60;i++){
      const w=720+4*i,h=460+2*i;
      if(paced)flow.request(w,h,true);else issue(w,h);
      if(i<60)await delay(Math.max(1,start+i*1000/60-performance.now()));
    }
    const during=(counts.acked-acks);
    flow?.finish();
    const released=performance.now();
    await until(()=>at(960,580));
    const settled=performance.now(),used=process.cpuUsage(cpu);
    if(counts.error)throw Error("Wayland error");
    console.log(JSON.stringify({app,reverse,turn,paced,issued,during,commits:counts.commit-commits,acks:counts.acked-acks,
      motionMs:Math.round(released-start),settleMs:+(settled-released).toFixed(2),cpuMs:Math.round((used.user+used.system)/1000)}));
  }
}finally{flow?.cancel();wl?.dispose();await vm.stop()}
