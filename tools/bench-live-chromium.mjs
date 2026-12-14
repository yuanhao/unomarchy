import {trialEngine} from "./engine-trial.mjs";
import {resolve} from "node:path";
import {scrollFixture} from "./browser-workload.mjs";
import {workload,reference} from "./v8-workload.mjs";
import {shellFixture} from "./shell-workload.mjs";
import {tilerFixture} from "./tiler-workload.mjs";
import {navigationFixture} from "./navigation-workload.mjs";
const navigation=process.argv[3]==="navigation";
const tiler=process.argv[3]==="tiler";
const shell=process.argv[3]==="shell";
const interval=Number(process.argv[2]??20);
const {createKernel,kernel}=await trialEngine(process.env.UNO_ENGINE??"pinned",process.env.UNO_TRIAL_DIR,interval);
const vm=await createKernel({kernel,worker:true,shm:true,cpus:4,memoryMiB:1024,distro:resolve("arch-next.erofs")});
async function sh(cmd,input){
  const r=await vm.exec("bash",["-ec","export XDG_RUNTIME_DIR=/tmp/xdg LC_ALL=C; cd /tmp; "+cmd],{input,signal:AbortSignal.timeout(180000)});
  if(r.exitCode) throw Error(String(r.stderr).slice(-200)||"Guest workload failed");
  return String(r.stdout).trim();
}
try{
  const page=navigation?navigationFixture():tiler?tilerFixture():shell?shellFixture():scrollFixture.replace('document.title="LOADED";',`
    const run=${workload}, frames=[];
    const next=()=>dispatchEvent(new KeyboardEvent("keydown"));
    async function finish(){
      const js=[];
      for(let i=0;i<3;i++) js.push(run());
      await fetch("/result",{method:"POST",body:JSON.stringify({frames,js})});
    }
    next();`).replace('document.title="END"+phase+" "+JSON.stringify(result);',`
      frames.push({...result});
      setTimeout(phase===2?finish:next,0);`);
  await sh(`mkdir -m700 xdg
sed -i '/^--password-store=/d' ~/.config/chromium-flags.conf
echo --password-store=basic >> ~/.config/chromium-flags.conf
cat >index.html`,page);
  await sh("cat >gate.py",`from http.server import HTTPServer,SimpleHTTPRequestHandler
from pathlib import Path
class Handler(SimpleHTTPRequestHandler):
    def do_POST(self):
        data=self.rfile.read(int(self.headers['Content-Length']))
        Path('pending').write_bytes(data)
        Path('pending').rename('report')
        self.send_response(204)
        self.end_headers()
server=HTTPServer(('127.0.0.1',8765),Handler)
Path('ready').touch()
server.serve_forever()`);
  const data=JSON.parse(await sh(`python3 gate.py </dev/null >gate.log 2>&1 &
until test -f ready; do sleep .1; done
chromium --headless=new --user-data-dir=/tmp/app http://127.0.0.1:8765/ </dev/null >chrome.log 2>&1 &
for i in {1..1200}; do test -s report && break; sleep .1; done
if ! test -s report; then tail -c 160 chrome.log >&2; exit 1; fi
cat report`));
  if(navigation){
    if(data.error || data.samples.length!==8 || data.samples.some(s=>
      ["grid","clipboard","apps","menu"].some(k=>!(s[k].ms>0) || s[k].mutations!==(!s.version && ["grid","clipboard"].includes(k)?24:0))))
      throw Error(data.error||"Invalid navigation result "+JSON.stringify(data));
  }else if(tiler){
    if(data.error || data.samples.length!==8 || data.samples.some(s=>!(s.ms>0) ||
      s.changes!==(s.version?100:140) || s.reads!==(s.version?100:280)))
      throw Error(data.error||"Invalid tiler results "+JSON.stringify(data));
  }else if(shell){
    if(data.samples.length!==6 || data.samples.some(s=>!s.same || s.writes!==(s.cached?0:400)))
      throw Error("Invalid shell benchmark");
  }else if(data.frames.length!==2 || data.frames.some((f,i)=>f.y!==[2904,0][i] || f.frame.count!==120 || f.sum!==59628255)
    || data.js.length!==3 || data.js.some(j=>j.check!==reference)) throw Error("Invalid browser result");
  const jitStats=vm.stats().jit;
  if(jitStats.failed || jitStats.refused) throw Error("Guest translation failed or refused");
  console.log(JSON.stringify({interval,...data}));
}finally{await vm.stop()}
