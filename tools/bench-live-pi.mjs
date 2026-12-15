import {liveHeat,heatDelta} from "./live-heat.mjs";
import {sampleExecution,samplingOptions,tierSnapshot,tierDelta} from "./runtime-tiers.mjs";
import {launchPrefix,runtimeDelta} from "./affinity.mjs";
import {trialEngine} from "./engine-trial.mjs";
import {resolve} from "node:path";
import {openAsBlob} from "node:fs";
import {createHash} from "node:crypto";
import {agents,agentFiles} from "./agent-files.mjs";
import {rpcSession} from "./snapshot-session.mjs";


const mask=process.env.UNO_LAB_AFFINITY;
const prefix=launchPrefix(mask);
const interval=Number(process.argv[3]??20);
const file=await openAsBlob(resolve(process.argv[2],"pi"));
const hash=createHash("sha256");
for await(const chunk of file.stream()) hash.update(chunk);
if(file.size!==agents.pi[0] || hash.digest("hex")!==agents.pi[1]) throw Error("Unexpected Pi build");
const {createKernel,kernel}=await trialEngine(process.env.UNO_ENGINE??"pinned",process.env.UNO_TRIAL_DIR,interval);
const heatMode=process.env.UNO_LAB_HEAT;
if(heatMode&&(mask!=="all"||sampleExecution||globalThis.unoMarkJit||process.env.UNO_ENGINE||interval!==20))throw Error("Heat trial requires standalone all-CPU control");
const heat=heatMode?await liveHeat(heatMode):null;
const vm=await createKernel({...samplingOptions,kernel:heat?.kernel??kernel,worker:true,shm:true,cpus:4,memoryMiB:1024,
  distro:resolve("arch-next.erofs"),mounts:{"/mnt/agents":{fs:agentFiles([["pi",file]]).fs,readOnly:true}}});
try{
  const cmd="stty -echo; mkdir -p /home/user/runtime/work; cd /home/user/runtime/work; "+
    "exec env -i HOME=/home/user/runtime TERM=xterm PATH=/usr/local/bin:/usr/bin:/bin LANG=C.UTF-8 "+
    "SHELL=/bin/bash USER=user PI_SKIP_VERSION_CHECK=1 "+prefix+"/mnt/agents/pi --mode rpc --no-session";
  const rpc=rpcSession(await vm.spawn("bash",["-ec",cmd],{cols:100,rows:30}));
  const session=(await rpc("get_state")).sessionId;
  async function check(command,expected){
    const r=await rpc("bash",{command,excludeFromContext:true});
    if(r.exitCode!==0 || r.cancelled || r.output.trim()!==expected)
      throw Error("Failed "+command.slice(0,30)+" "+JSON.stringify(r).slice(0,180));
  }
  if(mask)await check("awk '/^Cpus_allowed_list:/{print $2}' /proc/self/status",mask==="all"?"0-3":mask);
  await check("git init -q && seq 1 8000 > source.txt && git add source.txt && wc -l < source.txt","8000");
  for(let pass=0;pass<=3;pass++){
    const begin=heat?.snapshot?.();
    const snapshot=sampleExecution&&await tierSnapshot(vm);
    globalThis.unoMarkJit?.("pass"+pass,vm.stats().jit.compiled);
    const row={interval,pass};
    const before=mask&&vm.stats().jit,cpu=mask&&process.cpuUsage();
    async function time(name,fn){
      const probe=heatMode?.endsWith("clock")&&heat.snapshot();
      const usage=probe&&process.cpuUsage();
      const start=performance.now();
      await fn();
      row[name]=+(performance.now()-start).toFixed(2);
      if(probe){
        const {user,system}=process.cpuUsage(usage);
        (row.tasks??={})[name]={cpuUs:user+system,clock:heatDelta(probe,heat.snapshot())};
      }
    }
    await time("state",async()=>{if(!session || (await rpc("get_state")).sessionId!==session) throw Error("Session changed")});
    await time("search",()=>check("git grep -c '^7...$' -- source.txt","source.txt:1000"));
    await time("edit",()=>check("sed -i 's/^7000$/edited/' source.txt && git diff --numstat","1\t1\tsource.txt"));
    await time("verify",()=>check("gzip -c source.txt > data.gz && gzip -dc data.gz > copy && cmp source.txt copy && grep -nx edited copy && git checkout -- source.txt","7000:edited"));
    await time("sqlite",()=>check(`python3 -c 'import sqlite3
c=sqlite3.connect(":memory:")
c.execute("create table t(n integer)")
c.executemany("insert into t values(?)",((int(x),) for x in open("source.txt")))
print(c.execute("select sum(n) from t").fetchone()[0])'`,"32004000"));
    globalThis.unoMarkJit?.("end",vm.stats().jit.compiled);
    const counters=begin?heatDelta(begin,heat.snapshot()):undefined;
    if(snapshot)console.error(JSON.stringify({pass,...tierDelta(snapshot,await tierSnapshot(vm))}));
    if(mask){
      const used=process.cpuUsage(cpu);
      Object.assign(row,{mask,heatMode,counters,...runtimeDelta(vm,before),cpuMs:Math.round((used.user+used.system)/1000)});
    }
    console.log(JSON.stringify(row));
  }
}finally{heat?.close?.();await vm.stop()}
