// One fresh Node process per configuration, so all CPU workers inherit the same policy.
import { directDispatch } from "./arm-direct.mjs";
import { originalSmp } from "./arm-slots.mjs";
import { cpus } from "node:os";
import { hostBusyPercent } from "./cpu-sweep.mjs";
import { createKernel } from "unkernel/node";
import { resolve } from "node:path";
import { html, reference } from "./v8-workload.mjs";
const mode=process.argv[2]??"stock";
if(!["stock","interpreter","unchained","late","early","direct","original"].includes(mode)) throw Error("Unknown ARM JIT policy");
for(const k of ["KW_JIT_CHAIN","KW_JIT_COST","KW_JIT_V2","KW_JIT_TAIL"]) delete process.env[k];
if(mode==="unchained") process.env.KW_JIT_CHAIN="0";
if(mode==="late") process.env.KW_JIT_COST="2";
if(mode==="early") process.env.KW_JIT_COST="1";
const profile=process.argv.includes("--profile");
const smp=["direct","original"].includes(mode) ? await originalSmp() : null;
const kernel=smp ? Uint8Array.from(mode==="direct" ? directDispatch(smp) : smp) : undefined;
const vm=await createKernel({kernel,distro:resolve("arch-next.erofs"),worker:true,shm:true,cpus:4,memoryMiB:2048,
  jit:mode!=="interpreter",profile:profile?{insns:500000}:undefined});
async function sh(cmd,input){
  const r=await vm.exec("bash",["-c","export XDG_RUNTIME_DIR=/tmp/xdg; "+cmd],{input,signal:AbortSignal.timeout(150000)});
  if(r.exitCode) throw Error(String(r.stderr).slice(-400));
  return String(r.stdout);
}
try {
  await sh("mkdir -m700 /tmp/xdg; sed -i '/^--password-store=/d' ~/.config/chromium-flags.conf; echo --password-store=basic >> ~/.config/chromium-flags.conf; cat >/tmp/test.html",html);
  for(let trial=1;trial<=2;trial++){
    const pre=profile?await vm.profile():null;
    const host=cpus();
    const a=vm.stats().jit, t=performance.now();
    const out=await sh("chromium --headless=new --user-data-dir=/tmp/arm-"+trial+" --dump-dom file:///tmp/test.html");
    const wall=Math.round(performance.now()-t), b=vm.stats().jit;
    const result=JSON.parse(out.match(/<title>DONE(.*?)<\/title>/)?.[1]||"null");
    if(result?.check!==reference || result.rounds.length!==4) throw Error("Workload mismatch");
    const sum=i=>result.rounds.reduce((n,r)=>n+r[i],0);
    const jit=Object.fromEntries(["compileMs","compiled","bytes","failed","refused","freed"].map(k=>[k,Math.round(b[k]-a[k])]));
    if(jit.failed || jit.refused || (mode==="interpreter") !== (jit.compiled===0)) throw Error(JSON.stringify(jit));
    const row={mode,trial,wall,hostBusy:hostBusyPercent(host,cpus()),objects:sum(0),math:sum(1),jit};
    if(profile){
      const after=await vm.profile();
      row.totals=Object.fromEntries(Object.keys(after.totals).map(k=>[k,after.totals[k]-pre.totals[k]]));
      row.tiers={};
      for(const [snap,sign] of [[pre,-1],[after,1]]) for(const sample of snap.rows) {
        for(const [tier,n] of Object.entries(sample.tiers??{}))
          row.tiers[tier]=(row.tiers[tier]??0)+sign*n;
      }
      const counts=new Map();
      for(const [snap,sign] of [[pre,-1],[after,1]]) for(const f of snap.files){
        const name=f.path.split("/").pop();
        counts.set(name,(counts.get(name)||0)+sign*f.insnSamples);
      }
      row.files=[...counts].sort((a,b)=>b[1]-a[1]).slice(0,6);
      row.samples=[...counts.values()].reduce((a,b)=>a+b,0);
    }
    console.log(JSON.stringify(row));
  }
} finally {vm.stop();}
