import { createKernel } from "unkernel/node";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fixture } from "./browser-workload.mjs";
const vm = await createKernel({distro:resolve("arch-next.erofs"),worker:true,shm:true,cpus:4,memoryMiB:2048});
async function sh(cmd,input) {
  const r = await vm.exec("bash",["-c","export XDG_RUNTIME_DIR=/tmp/xdg; "+cmd],{input,signal:AbortSignal.timeout(60000)});
  if (r.exitCode) throw Error(String(r.stderr).slice(-300));
  return String(r.stdout);
}
try {
  await sh("mkdir -m700 /tmp/xdg; sed -i '/^--password-store=/d' ~/.config/chromium-flags.conf; echo --password-store=basic >> ~/.config/chromium-flags.conf; cat >/tmp/test.html",fixture);
  await sh("cat >/tmp/metrics.py",readFileSync(new URL("./renderer-metrics.py",import.meta.url),"utf8"));
  await sh("python3 /tmp/metrics.py file:///tmp/test.html </dev/null >/tmp/log 2>&1 &");
  let done=false;
  for(let i=0;i<16;i++){
    await new Promise(resolve=>setTimeout(resolve,3000));
    const data=await sh("cat /tmp/watch-metrics 2>/dev/null || true");
    if (!data) continue;
    console.log(data);
    if(data.includes('"error"')){console.log(await sh("tail -c 550 /tmp/log"));throw Error("probe failed");}
    const row=JSON.parse(data);
    if(row.loadEventFired && row.ms>23000 && row.Nodes>=2000 && row.ScriptDuration>0 && row.LayoutDuration>0) {
      done=true;
      break;
    }
  }
  if (!done) throw Error("Incomplete renderer sample");
} finally { vm.stop(); }
