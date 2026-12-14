import {createKernel} from "unkernel/node";
import {openAsBlob,readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {resolve} from "node:path";
import {Worker} from "node:worker_threads";
import {agents,agentFiles} from "../agent-files.mjs";
import {rpcSession} from "../snapshot-session.mjs";
import {files,ref} from "./fixture.mjs";
import {serve} from "./trial.mjs";

const pi=await openAsBlob(resolve(process.argv[2],"pi"));
const hash=createHash("sha256");
for await(const chunk of pi.stream())hash.update(chunk);
if(pi.size!==agents.pi[0]||hash.digest("hex")!==agents.pi[1])throw Error("Unexpected Pi build");
const binary=await openAsBlob(resolve(process.argv[3]));
const digest=createHash("sha256");
for await(const chunk of binary.stream())digest.update(chunk);
if(digest.digest("hex")!=="9189756f81aa0d5c706826f2a7763227a5abba0b5ca8c770096a25f35cf10e55")throw Error("Unexpected Node build");
const runtime={
  getattr(path){
    if(path==="/")return {type:"dir",mode:0o555};
    if(path==="/node")return {type:"file",mode:0o555,size:binary.size};
    throw Object.assign(Error("Unknown runtime"),{code:"ENOENT"});
  },
  readdir(){return [{name:"node",type:"file"}]},
  open(path){
    if(path!=="/node")throw Error("Unknown binary");
    return {async read(offset,length){
      return new Uint8Array(await binary.slice(offset,offset+length).arrayBuffer());
    }};
  }
};
const vm=await createKernel({worker:true,shm:true,cpus:4,memoryMiB:1536,distro:resolve("arch-next.erofs"),
  mounts:{"/mnt/runtime":{fs:runtime,readOnly:true},"/mnt/agents":{fs:agentFiles([["pi",pi]]).fs,readOnly:true}}});
const worker=new Worker(new URL("./project-worker.mjs",import.meta.url));
async function sh(cmd,input){
  const r=await vm.exec("bash",["-ec","cd /tmp; "+cmd],{input,signal:AbortSignal.timeout(60000)});
  if(r.exitCode!==0)throw Error(String(r.stderr).slice(-1200));
  return String(r.stdout);
}
let stopping=false;
try{
  vm.vsock.listen(5070,conn=>serve(conn,worker).catch(e=>{if(!stopping)console.error(e.message)}));
  await sh("mkdir -m700 bench;cat >bench/fixture.json",JSON.stringify(files));
  for(const name of ["project-task.mjs","pi-bridge.py"])
    await sh("cat >bench/"+name,readFileSync(new URL(name,import.meta.url),"utf8"));
  await sh("cat >bench/cli.mjs",`import {createProject} from "./project-task.mjs";
import {createInterface} from "node:readline";
const dispatch=createProject();
createInterface({input:process.stdin}).on("line",line=>console.log(JSON.stringify(dispatch(JSON.parse(line)))));`);
  const setup=JSON.parse(await sh(`cd bench
python3 pi-bridge.py </dev/null >log 2>&1 &
pid=$!
until test -s ready; do kill -0 "$pid" || { head -c 950 log >&2;exit 1; };sleep .1;done
cat ready`));
  const cmd="stty -echo; mkdir -p /home/user/runtime/work; cd /home/user/runtime/work; "+
    "exec env -i HOME=/home/user/runtime TERM=xterm PATH=/usr/local/bin:/usr/bin:/bin LANG=C.UTF-8 "+
    "SHELL=/bin/bash USER=user PI_SKIP_VERSION_CHECK=1 /mnt/agents/pi --mode rpc --no-session";
  const rpc=rpcSession(await vm.spawn("bash",["-ec",cmd],{cols:100,rows:30}));
  const session=(await rpc("get_state")).sessionId;
  async function bash(command){
    const r=await rpc("bash",{command,excludeFromContext:true});
    if(r.exitCode!==0||r.cancelled)throw Error("Pi command failed");
    return r.output.trim();
  }
  await bash("umask 077; echo dummy > .trial-state");
  const samples=[];
  const references=new Map();
  for(const op of ["find","tokens","indexed"]){
    for(const [i,term] of (op==="find"?["createKernel","requestAnimationFrame","worker.","WebSocket","onmessage","Wayland"]:["get","on","set","create","load","worker"]).entries()){
      const row={op,term};
      let expected;
      const reverse=Boolean(i%2)!==process.argv.includes("--reverse");
      for(const mode of reverse?["host","guest"]:["guest","host"]){
        const start=performance.now();
        const raw=await bash("cd /tmp/bench && echo '"+mode+" "+op+" "+term+"' >request && cat response");
        const ms=Math.round(performance.now()-start);
        const {data,ms:compute}=JSON.parse(raw);
        if(!data.length||expected&&expected!==JSON.stringify(data))throw Error("Result mismatch");
        expected=JSON.stringify(data);
        row[mode]={ms,compute};
      }
      if(op==="tokens")references.set(term,expected);
      if(op==="indexed"&&expected!==references.get(term))throw Error("Index mismatch");
      samples.push(row);
      if(!session||(await rpc("get_state")).sessionId!==session)throw Error("Session changed");
    }
  }
  if(await bash("cat .trial-state")!=="dummy")throw Error("Workspace changed");
  console.log(JSON.stringify({ref,setup,samples}));
}finally{stopping=true;await worker.terminate();await vm.stop()}
