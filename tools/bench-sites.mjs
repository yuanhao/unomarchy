import {createKernel,nodeFs} from "unkernel/node";
import {createHeadless} from "wland/headless";
import {resolve} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {createInterface} from "node:readline";
import {siteRelay} from "./site-relay.mjs";
import {encodePNG} from "wland/headless";
import {writeFileSync} from "node:fs";
const sites={
  todo:["https://todomvc.com/examples/react/dist/",/TodoMVC: React/i],
  github:["https://github.com/yuanhao/unomarchy",/yuanhao.*unomarchy/i],
  wiki:["https://en.wikipedia.org/wiki/Linux",/Linux.*Wikipedia/],
  youtube:["https://www.youtube.com/watch?v=aqz-KE-bpKQ",/Big Buck Bunny/i],
  react:["https://react.dev/learn",/Quick Start/i]
};
const [app,site,dir,out]=process.argv.slice(2);
if(!["chromium","ladybird"].includes(app)||!Object.hasOwn(sites,site)||!out)throw Error("Expected browser, site, payload directory and output prefix");
const [url,expected]=sites[site];
const relay=await siteRelay();
const mounts=app==="chromium"?{}:{"/mnt/lab":{fs:nodeFs(resolve(dir)),readOnly:true}};
const launch=app==="ladybird"?"ladybird --new-window --private":"chromium --ozone-platform=wayland --user-data-dir=/tmp/test-profile --password-store=basic --disable-gpu --incognito --disable-smooth-scrolling --disable-quic --disable-background-networking";
const vm=await createKernel({worker:true,shm:true,cpus:4,memoryMiB:2048,distro:resolve("arch-next.erofs"),mounts,net:relay.net});
let wl;
const result={app,site,network:relay.stats};
async function sh(cmd){
  const r=await vm.exec("bash",["-ec","export XDG_RUNTIME_DIR=/tmp/xdg WAYLAND_DISPLAY=wayland-0 XDG_SESSION_TYPE=wayland GDK_BACKEND=wayland GSK_RENDERER=cairo QT_QPA_PLATFORM=wayland; "+cmd],{signal:AbortSignal.timeout(120000)});
  if(r.exitCode!==0)throw Error(String(r.stderr).slice(-450));
  return String(r.stdout).trim();
}
const now=()=>Math.round(performance.now());
async function waitFor(fn,timeout,interval=100){
  const end=now()+timeout;
  do{if(fn())return true;await delay(interval)}while(now()<end);
  return false;
}
try{
  wl=await createHeadless({link:vm.vsock.listen(1023),width:1024,height:768,decorations:"server",
    buffers:{open:h=>vm.shm.openId(h.id),view(f,off,len){try{return f.inPlace?f.views(off,len):null}catch{return null}},
      read:async(f,off,dst)=>dst.set(await f.read(off,dst.length)),close:f=>void f.close()},
    onEvent(e){if(e.type==="error")(result.errors??=[]).push(String(e.message).slice(-150))}
  });
  if(app!=="chromium")await sh("sudo -n tar -xf /mnt/lab/payload.tar -C / --no-same-owner;sudo -n ldconfig;sudo -n glib-compile-schemas /usr/share/glib-2.0/schemas");
  await sh("mkdir -m700 /tmp/xdg; /usr/lib/kw/bin/wland true >/tmp/wl.log 2>&1");
  if(process.argv.includes("--expanded"))result.expanded=true;
  const start=now();
  await sh(`dbus-run-session -- ${launch} '${url}' </dev/null >/tmp/app.log 2>&1 &`);
  if(!await waitFor(()=>wl.windows().length,35000))throw Error("No window");
  result.windowMs=now()-start;
  const target=wl.windows()[0];
  wl.setTiled(target,15,1024,768);
  const title=()=>wl.window(target)?.title||"";
  const shot=async label=>writeFileSync(out+"-"+label+".png",await encodePNG(wl.screenshot()));
  if(await waitFor(()=>expected.test(title())||/error|failed|consent|before you continue/i.test(title()),45000))
    result.titleMs=now()-start;
  result.title=title().slice(0,120);
  // Wait for non-uniform content below the toolbar. This heuristic can
  // also trigger on a skeleton or error page. Review both captures.
  const painted=()=>{
    const {width,height,data}=wl.screenshot();
    let changes=0;
    for(let y=210;y<height-40;y+=4)for(let x=85;x<width-70;x+=4){
      const i=4*(y*width+x);
      if(Math.abs(data[i]-data[i-16])>35)changes++;
    }
    return changes>350;
  };
  if(await waitFor(painted,60000,1000))result.contentSampleMs=now()-start;
  await delay(8000);
  await shot("initial");
  if(process.argv.includes("--inspect")){
    // Inspect the current frame before sending a click. Only local input is accepted.
    const input=createInterface({input:process.stdin,terminal:false});
    result.actions=[];
    const timer=setTimeout(()=>input.close(),240000);
    try{
      console.error("Ready for shot, scroll, click X Y, or done");
      for await(const line of input){
        if(line==="done")break;
        const click=line.match(/^click (\d{1,4}) (\d{1,4})$/);
        if(click && +click[1]<1024 && +click[2]<768)wl.click(+click[1],+click[2]);
        else if(line==="scroll"){wl.pointerMove(450,500);wl.scroll(4)}
        else if(line!=="shot")continue;
        result.actions.push([now()-start,line]);
        await delay(1200);
        await shot("check"+result.actions.length);
        if(!title())break;
      }
    }finally{clearTimeout(timer);input.close()}
  }
  if(process.argv.includes("--interact") && ["youtube","react"].includes(site) && expected.test(title())){
    result.action=site==="youtube"?"playback shortcut":"search shortcut";
    await delay(15000);
    await shot("before");
    if(site==="youtube"){
      if(process.argv.includes("--player-click")){
        result.action="player click";
        wl.click(370,420);
      }else{wl.keyDown(37);wl.keyUp(37)}
      await delay(12000);
      await shot("play");
      await delay(18000);
      await shot("later");
      if(process.argv.includes("--player-click")){
        await delay(25000);
        await shot("final");
      }
    }else if(site==="react"){
      wl.keyDown(29);wl.keyDown(37);wl.keyUp(37);wl.keyUp(29);
      await delay(3500);
      for(const key of [31,20,30,20,18]){wl.keyDown(key);wl.keyUp(key);await delay(400)}
      await delay(5000);
      await shot("search");
      wl.keyDown(1);wl.keyUp(1);
    }
  }
  if(site==="todo" && expected.test(title())){
    result.action="add task";
    for(const key of [20,18,31,20,28]){wl.keyDown(key);wl.keyUp(key);await delay(400)}
    await delay(4000);
    await shot("task");
  }
  wl.pointerMove(450,500);
  for(let i=0;i<5;i++){wl.scroll(1);await delay(120)}
  await delay(7000);
  await shot("scroll");
  if(!title())result.windowLost=true;
  result.endTitle=title().slice(0,120);
  result.expectedTitle=expected.test(result.endTitle);
  result.elapsedMs=now()-start;
}catch(e){result.failure=e.message.slice(-240)}
finally{
  if(!result.expectedTitle)console.error(await sh("tail -c 4500 /tmp/app.log || true").catch(()=>null));
  console.log(JSON.stringify(result));
  wl?.dispose();await vm.stop();relay.server.close();
}
