import {trialEngine} from "./engine-trial.mjs";
import {resolve} from "node:path";
import {cpus} from "node:os";
import {setTimeout as delay} from "node:timers/promises";

import {terminalProbe,terminalCommand,quantile} from "./runtime-probe.mjs";
import {hostBusyPercent} from "./cpu-sweep.mjs";

const interval=Number(process.argv[2]??20);
const policy=process.argv[3]??"stock";
const prefix=new Map([["stock",""],["nice","nice -n 10 "],["reserve","taskset -c 1-3 "]]);
if(!prefix.has(policy)) throw Error("Invalid load policy");
const {createKernel,kernel}=await trialEngine(process.env.UNO_ENGINE??"pinned",process.env.UNO_TRIAL_DIR,interval);
const vm=await createKernel({kernel,worker:true,shm:true,cpus:4,memoryMiB:1024,distro:resolve("arch-next.erofs")});
async function sh(cmd,input){
  const r=await vm.exec("bash",["-ec","cd /tmp; "+cmd],{input,signal:AbortSignal.timeout(60000)});
  if(r.exitCode) throw Error(String(r.stderr).slice(-200));
  return String(r.stdout).trim();
}
try{
  const term=terminalProbe(await vm.spawn("bash",["-ec",terminalCommand]));
  await term.ready;
  for(let i=0;i<5;i++) await term.key();
  await sh("cat > load.py",`from pathlib import Path
import hashlib,sys,time
n=0
data=bytes(262144)
expected=hashlib.sha256(data).digest()
start=time.monotonic()
Path("ready"+sys.argv[1]).touch()
while not Path("stop").exists():
    assert hashlib.sha256(data).digest()==expected
    n+=1
Path("result"+sys.argv[1]).write_text(str(n*.25/(time.monotonic()-start)))
`);
  for(const workers of [0,4]){
    if(workers && policy==="reserve") await sh("taskset -c 1-3 true");
    if(workers) await sh("for i in 1 2 3 4; do "+prefix.get(policy)+"python3 load.py $i </dev/null >/tmp/log$i 2>&1 & done; until test -e ready1 && test -e ready2 && test -e ready3 && test -e ready4; do sleep .05; done");
    const samples=[], host=cpus(),cpu=process.cpuUsage(),start=performance.now();
    for(let i=0;i<80;i++){
      await delay(15+(i*17)%23);
      samples.push(+((await term.key()).toFixed(2)));
    }
    const ms=Math.round(performance.now()-start),busy=hostBusyPercent(host,cpus()),used=process.cpuUsage(cpu);
    const mibPerSec=workers?Number(await sh("touch stop; until test -s result1 && test -s result2 && test -s result3 && test -s result4; do sleep .05; done; awk '{s+=$1}END{print s}' result?")):0;
    if(workers && !(mibPerSec>0)) throw Error("Missing load result");
    console.log(JSON.stringify({interval,policy,workers,ms,busy,cpuMs:Math.round((used.user+used.system)/1000),mibPerSec,p50:quantile(samples,.5),p95:quantile(samples,.95),samples}));
  }
}finally{await vm.stop()}
