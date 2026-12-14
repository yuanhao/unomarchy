// Run separately from timing comparisons. No network or persistent disk.
import { createKernel } from "unkernel/node";
import { resolve } from "node:path";
import { cpuOrder } from "./cpu-sweep.mjs";
import { fixture } from "./browser-workload.mjs";
const counts = cpuOrder(process.env.CPUS ?? "4", 0);
if (counts.length !== 1) throw Error("Profile one CPU count per process");
const vm = await createKernel({ distro:resolve(process.argv[2]), worker:true, shm:true,
  cpus:counts[0], memoryMiB:2048, profile:{insns:500000} });
async function sh(cmd, input) {
  const r = await vm.exec("bash", ["-c", "export XDG_RUNTIME_DIR=/tmp/xdg PATH=/usr/share/omarchy/bin:$PATH; "+cmd],
    { input, signal:AbortSignal.timeout(120000) });
  if (r.exitCode) throw Error(String(r.stderr).slice(-400));
  return String(r.stdout);
}
async function phase(name,cmd,input) {
  const before=await vm.profile(), a=vm.stats(), start=performance.now();
  const output=await sh(cmd,input);
  const ms=Math.round(performance.now()-start), b=vm.stats(), after=await vm.profile();
  const jit=Object.fromEntries(["compiled","compileMs","freed","failed","refused","gcNudges"].map(k=>[k,Math.round(b.jit[k]-a.jit[k])]));
  function diff(field,key) {
    const m=new Map();
    for(const [snap,sign] of [[before,-1],[after,1]]) for(const row of snap[field]){
      const k=key(row);
      m.set(k,(m.get(k)||0)+sign*row.insnSamples);
    }
    return [...m].sort((a,b)=>b[1]-a[1]).slice(0,5);
  }
  const title=output.match(/<title>DONE(.*?)<\/title>/)?.[1];
  if(name.startsWith("browser") && JSON.parse(title || "null")?.sum !== 59628255) throw Error("Page did not complete");
  console.log(JSON.stringify({name,ms,requestedCpus:counts[0],cpus:b.cpus,jit,live:b.jit.live,files:diff("files",r=>r.path.split("/").pop()),
    sites:diff("sites",r=>r.path.split("/").pop()+"+"+r.off),title}));
}
try {
  const html=fixture.split("const gaps=")[0]+'document.title="DONE"+JSON.stringify(result);</script>';
  await sh("mkdir -m700 /tmp/xdg; sed -i '/^--password-store=/d' ~/.config/chromium-flags.conf; echo --password-store=basic >> ~/.config/chromium-flags.conf; cat >/tmp/test.html",html);
  for(const name of ["browser-first","browser-relaunch"]) await phase(name,"chromium --headless=new --dump-dom file:///tmp/test.html");
  await phase("versions","omarchy-launch-versions");
  await phase("copy-256MiB","python3 -","a=bytearray(1048576)\nb=bytearray(len(a))\nfor _ in range(256): b[:]=a");
  await phase("getpid-100k","python3 -","import os\nfor _ in range(100000): os.getpid()");
  console.log(await sh("readelf -Ws /usr/lib/libc.so.6 | awk '$2 ~ /^000000000009[fF]/ {print $2,$3,$8}' | head -20; ls /var/cache/fontconfig | wc -l"));
} finally { vm.stop(); }
