// Offline guest Chromium. Compare tiering policies on identical cold profiles.
import { createKernel } from "unkernel/node";
import { resolve } from "node:path";

import { html, reference } from "./v8-workload.mjs";
const variants={stock:"",baseline:"--js-flags=--max-opt=1",eager:"--js-flags=--always-sparkplug"};
const vm=await createKernel({distro:resolve("arch-next.erofs"),worker:true,shm:true,cpus:4,memoryMiB:2048});
async function sh(cmd,input) {
  const r=await vm.exec("bash",["-c","export XDG_RUNTIME_DIR=/tmp/xdg; "+cmd],{input,signal:AbortSignal.timeout(120000)});
  if(r.exitCode||/unrecognized flag|illegal value|Error: flag/i.test(String(r.stderr))) throw Error(String(r.stderr).slice(0,600));
  return String(r.stdout);
}
try {
  await sh("mkdir -m700 /tmp/xdg; sed -i '/^--password-store=/d' ~/.config/chromium-flags.conf; echo --password-store=basic >> ~/.config/chromium-flags.conf; cat >/tmp/test.html",html);
  let trial=0;
  const orders=[["stock","baseline","eager"],["baseline","eager","stock"],["eager","stock","baseline"]];
  if(process.argv.includes("--reverse")) orders.reverse().forEach(order=>order.reverse());
  for(const order of orders){
    for(const mode of order){
      const t=performance.now(), before=vm.stats().jit.compileMs;
      const out=await sh("chromium --headless=new --user-data-dir=/tmp/v8-"+(++trial)+" "+variants[mode]+" --dump-dom file:///tmp/test.html");
      const wall=Math.round(performance.now()-t),compile=Math.round(vm.stats().jit.compileMs-before);
      const result=JSON.parse(out.match(/<title>DONE(.*?)<\/title>/)?.[1]||"null");
      if(result?.check!==reference) throw Error("Checksum mismatch");
      const {rounds}=result;
      const sum=i=>rounds.reduce((n,r)=>n+r[i],0);
      console.log(JSON.stringify({trial,mode,wall,compile,objects:sum(0),math:sum(1),rounds}));
    }
  }
} finally {vm.stop();}
