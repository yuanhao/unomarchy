import {registerKernel} from "./arm-registers.mjs";
import {dispatchSession} from "./dispatch-session.mjs";
import {thresholdKernel} from "./arm-threshold.mjs";
import {cpus} from "node:os";
import {hostBusyPercent} from "./cpu-sweep.mjs";
import {createKernel} from "unkernel/node";
import {resolve} from "node:path";
import {openAsBlob} from "node:fs";
import {createHash} from "node:crypto";
import {stripVTControlCharacters} from "node:util";
import {setTimeout as delay} from "node:timers/promises";
import {agents,agentFiles} from "./agent-files.mjs";

const [dir,...flags]=process.argv.slice(2);
if(!dir || flags.some(f=>!["--copy","--pty","--reverse","--profile","--first","--counts","--registers"].includes(f))) {
  throw Error("Usage: bench-agents.mjs DIR [--copy] [--pty] [--reverse] [--profile] [--first] [--counts] [--registers]");
}
const entries=[];
for(const [name,[size,digest]] of Object.entries(agents)){
  const file=await openAsBlob(resolve(dir,name));
  const hash=createHash("sha256");
  for await(const chunk of file.stream()) hash.update(chunk);
  if(file.size!==size || hash.digest("hex")!==digest) throw Error("Unexpected build of "+name);
  entries.push([name,file]);
}
const {fs,stats}=agentFiles(entries);
const order=["yoyo","codex","pi","claude","opencode"];
if(flags.includes("--reverse")) order.reverse();
const profile=flags.includes("--profile");
const threshold=Number(process.env.ARM_THRESHOLD ?? 131072);
for(const k of ["KW_JIT_CHAIN","KW_JIT_COST","KW_JIT_V2","KW_JIT_TAIL"]) delete process.env[k];
if(flags.includes("--counts") && (profile || process.env.ARM_THRESHOLD!==undefined)) throw Error("Count separately");
const registers=flags.includes("--registers");
if(registers && (flags.includes("--counts") || process.env.ARM_THRESHOLD!==undefined)) throw Error("Run register narrowing separately");
const counts=flags.includes("--counts")?await dispatchSession():null;
const kernel=registers?await registerKernel():process.env.ARM_THRESHOLD===undefined?counts?.kernel:await thresholdKernel(threshold);
const vm=await createKernel({kernel,profile:profile?{insns:500000}:undefined,distro:resolve("arch-next.erofs"),worker:true,shm:true,cpus:4,memoryMiB:2048});
const elapsed=t=>Math.round(performance.now()-t);
async function run(command){
  const result=await vm.exec("bash",["-ec",command],{signal:AbortSignal.timeout(180000)});
  if(result.exitCode) throw Error(String(result.stderr).slice(-250) || "Guest exit "+result.exitCode);
  return String(result.stdout).trim();
}
try {
  await vm.mount("/mnt/agents",fs,{readOnly:true});
  for(const name of order){
    const mode=name==="yoyo"?"image":flags.includes("--copy")?"copy":"mount";
    const home="/home/user/test-"+name;
    await run("mkdir -p "+home+"/empty");
    let path=mode==="image"?"/usr/local/bin/yoyo":"/mnt/agents/"+name;
    const cmd="cd "+home+"/empty && exec env -i HOME="+home+
      " TERM=xterm-256color LANG=C.UTF-8 PATH=/usr/local/bin:/usr/bin:/bin USER=user SHELL=/bin/bash PI_SKIP_VERSION_CHECK=1 DISABLE_AUTOUPDATER=1 OPENCODE_DISABLE_AUTOUPDATE=true ";
    for(const pass of flags.includes("--pty")?["pty"]:flags.includes("--first")?["first"]:["first","repeat"]){
      const {bytes,reads}=stats;
      let prepMs=0;
      if(mode==="copy" && pass!=="repeat"){
        const start=performance.now();
        if(name==="pi") await run("cp /mnt/agents/package.json "+home+"/");
        await run("cp "+path+" "+home+"/ && chmod 755 "+home+"/"+name);
        path=home+"/"+name;
        prepMs=elapsed(start);
      }
      const before=profile?await vm.profile():counts?.snapshot();
      const host=cpus(),jit=vm.stats().jit,cpu=process.cpuUsage();
      const start=performance.now();
      const result=pass==="pty"?await interactive(name,cmd+path,start):{version:await run(cmd+path+" --version")};
      const ms=elapsed(start),usage=process.cpuUsage(cpu),busy=hostBusyPercent(host,cpus());
      const after=vm.stats().jit;
      if(after.failed!==jit.failed || after.refused!==jit.refused) throw Error("Translation failure");
      if(counts) Object.assign(result,counts.delta(before));
      if(profile){
        const end=await vm.profile();
        result.totals=Object.fromEntries(Object.keys(end.totals).map(k=>[k,end.totals[k]-before.totals[k]]));
        result.tiers={};
        for(const [snap,sign] of [[before,-1],[end,1]]) for(const sample of snap.rows)
          for(const [tier,n] of Object.entries(sample.tiers??{})) result.tiers[tier]=(result.tiers[tier]??0)+sign*n;
      }
      console.log(JSON.stringify({name,mode,pass,threshold,registers,prepMs,ms,cpuMs:Math.round((usage.user+usage.system)/1000),busy,compiled:after.compiled-jit.compiled,compileMs:Math.round(after.compileMs-jit.compileMs),bytes:stats.bytes-bytes,reads:stats.reads-reads,...result}));
      if(result.version!==undefined && !result.version.includes(agents[name]?.[2]??"yoyo")) throw Error("Unexpected "+name+" version");
    }
    if(mode==="copy") await run("rm "+path);
  }
}finally{counts?.close();vm.stop()}

async function interactive(name,cmd,start){
  const markers={
    yoyo:["enternumberorname","provider"],
    codex:["signinwithchatgpt","sign-in"],
    pi:["nomodelsavailable","no-model"],
    claude:["unabletoconnecttoanthropicservices","offline-error"],
    opencode:["askanything","prompt"]
  };
  const [marker,label]=markers[name];
  const pty=await vm.spawn("bash",["-c",cmd],{cols:100,rows:30});
  const decoder=new TextDecoder();
  let firstMs=null,markerMs=null,text="",done=false,error;
  const pipe=pty.output.pipeTo(new WritableStream({write(chunk){
    const raw=decoder.decode(chunk,{stream:true});
    // Respond to terminal probes only. Never send a key or accept a prompt.
    if(raw.includes("\x1b[6n")) pty.write("\x1b[1;1R").catch(()=>{});
    if(raw.includes("\x1b[c")) pty.write("\x1b[?1;2c").catch(()=>{});
    text=(text+raw).slice(-32000);
    const plain=stripVTControlCharacters(text).toLowerCase().replace(/\s+/g,"");
    if(firstMs===null && /[a-z]{3}/.test(plain)) firstMs=elapsed(start);
    if(markerMs===null && plain.includes(marker)) markerMs=elapsed(start);
  }})).catch(e=>{error=e});
  pty.ended.then(()=>done=true,e=>{done=true;error=e});
  try {
    while(!done && elapsed(start)<90000 && (markerMs===null || elapsed(start)<markerMs+500)) await delay(50);
    if(error) throw error;
    if(markerMs===null) console.error(name,"No terminal marker");
    return {firstMs,markerMs,status:markerMs!==null?label:done?"exit":"timeout",exited:done};
  }finally{
    if(!done) pty.kill("SIGKILL");
    await Promise.race([pipe,delay(2000)]);
    pty.close();
  }
}
