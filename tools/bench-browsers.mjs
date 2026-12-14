import {createKernel,nodeFs} from "unkernel/node";
import {createHeadless} from "wland/headless";
import {resolve} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
const app=process.argv[2];
const commands={
  chromium:"chromium --ozone-platform=wayland --user-data-dir=/tmp/test-profile --password-store=basic --disable-gpu --incognito --disable-smooth-scrolling",
  netsurf:"netsurf",
  ladybird:"ladybird --new-window --private",
  epiphany:"epiphany --private-instance"
};
if(!Object.hasOwn(commands,app))throw Error("Unknown browser");
const offlineWebKit=app==="epiphany" && process.argv.includes("--offline-webkit");
if(offlineWebKit)commands.epiphany="env WEBKIT_DISABLE_DMABUF_RENDERER=1 "+commands.epiphany;
const mounts=app==="chromium"?{}:{"/mnt/lab":{fs:nodeFs(resolve(process.argv[3])),readOnly:true}};
const vm=await createKernel({worker:true,shm:true,cpus:4,memoryMiB:1536,distro:resolve("arch-next.erofs"),mounts});
let wl;
const busy=process.argv.includes("--busy");
const settleMs=process.argv.includes("--settled")?15000:1500;
const result={app,busy,settleMs};
if(offlineWebKit)result.offlineWebKit=true;
async function sh(cmd){
  const r=await vm.exec("bash",["-ec","export XDG_RUNTIME_DIR=/tmp/xdg WAYLAND_DISPLAY=wayland-0 XDG_SESSION_TYPE=wayland GDK_BACKEND=wayland GSK_RENDERER=cairo QT_QPA_PLATFORM=wayland; "+cmd],{signal:AbortSignal.timeout(120000)});
  if(r.exitCode!==0)throw Error(String(r.stderr).slice(-450));
  return String(r.stdout).trim();
}
const now=()=>Math.round(performance.now());
async function waitFor(fn,timeout){
  const end=now()+timeout;
  do{if(fn())return true;await delay(5)}while(now()<end);
  return false;
}
try{
  wl=await createHeadless({link:vm.vsock.listen(1023),width:1024,height:768,decorations:"server",
    buffers:{open:h=>vm.shm.openId(h.id),view(f,off,len){try{return f.inPlace?f.views(off,len):null}catch{return null}},
      read:async(f,off,dst)=>dst.set(await f.read(off,dst.length)),close:f=>void f.close()},
    onEvent(e){if(e.type==="error")(result.errors??=[]).push(String(e.message).slice(-150))}
  });
  if(app!=="chromium")await sh("sudo -n tar -xf /mnt/lab/payload.tar -C / --no-same-owner;sudo -n ldconfig;sudo -n glib-compile-schemas /usr/share/glib-2.0/schemas");
  if(offlineWebKit)await sh(`sudo -n tee /usr/share/glib-2.0/schemas/99-lab.gschema.override >/dev/null <<'END'
[org.gnome.Epiphany]
content-filters=[]
[org.gnome.Epiphany.web]
hardware-acceleration-policy='never'
END
sudo -n glib-compile-schemas --strict /usr/share/glib-2.0/schemas`);
  await sh(`mkdir -m700 /tmp/xdg
/usr/lib/kw/bin/wland true >/tmp/wl.log 2>&1
cat >/tmp/local.html <<'HTML'
<!doctype html><meta charset=utf-8><title>Fixture</title><body>
<input id="field" autofocus>
${Array.from({length:500},(_,i)=>"<p>Sample item "+i+"</p>").join("\n")}
<script>
let fieldNode=document.getElementById("field");
fieldNode.oninput=()=>document.title="Typed"+fieldNode.value;
window.onscroll=()=>{
  ${busy?'for(let i=1;i<=100;i++)document.body.children[i].style.color="rgb("+Math.floor(scrollY%200)+",50,90)";':""}
  document.title="Pos"+Math.round(window.scrollY);
};
window.onload=()=>{
  fieldNode.focus();
  let start=performance.now(),sum=0;
  for(let i=0;i<1000000;i++)sum=(sum+i)|0;
  if(sum===1783293664 && document.body.scrollHeight>2000)
    document.title="Ready"+Math.round(performance.now()-start);
};
</script>
HTML`);
  const pss="sudo -n bash -c 'cat /proc/[0-9]*/smaps_rollup 2>/dev/null' | awk '/^Pss:/{s+=$2}END{print s+0}'";
  const before=Number(await sh(pss));
  const start=now();
  await sh(`dbus-run-session -- ${commands[app]} file:///tmp/local.html </dev/null >/tmp/app.log 2>&1 &`);
  const match=re=>wl.windows().find(w=>re.test(w.title));
  if(!await waitFor(()=>wl.windows().length,30000))throw Error("No window");
  result.windowMs=now()-start;
  if(!await waitFor(()=>match(/Fixture|Ready\d/),60000))throw Error("No fixture title");
  result.titleMs=now()-start;
  if(await waitFor(()=>match(/Ready\d/),5000)){
    result.readyMs=now()-start;
    const target=match(/Ready\d/);
    result.loopMs=Number(target.title.match(/Ready(\d+)/)[1]);
    wl.setTiled(target,15,720,460);
    await delay(settleMs);
    result.pssDeltaKiB=Number(await sh(pss))-before;
    result.typeMs=[];
    for(let i=1;i<=5;i++){
      const t=now();
      wl.keyDown(30);wl.keyUp(30);
      if(!await waitFor(()=>match(new RegExp("Typed"+"a".repeat(i))),3000))break;
      result.typeMs.push(now()-t);
      await delay(150);
    }
    wl.pointerMove(360,350);
    await delay(300);
    result.wheel=[];
    for(let i=0;i<5;i++){
      const prev=wl.window(target)?.title,t=now();
      wl.scroll(1);
      if(!await waitFor(()=>wl.window(target)?.title!==prev&&match(/Pos\d/),3000))break;
      const ms=now()-t;
      await delay(600);
      result.wheel.push([ms,wl.window(target)?.title.match(/Pos(\d+)/)?.[1]]);
    }
  }else result.pssDeltaKiB=Number(await sh(pss))-before;
}catch(e){result.failure=e.message.slice(-450)}
finally{
  result.titles=wl?.windows().map(w=>w.title.slice(0,90));
  if(!result.readyMs)console.error(await sh("tail -c 1300 /tmp/app.log || true").catch(()=>null));
  console.log(JSON.stringify(result));
  wl?.dispose();await vm.stop();
}
