import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {Worker} from "node:worker_threads";
import {createKernel} from "unkernel/node";
import {serve} from "./trial.mjs";

// Only committed source from the fixed research revision. No mounted directories.
const ref="b2d432ff3626be9f41e5457f31a4ceaff260058d";
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"});
const names=git("ls-tree","-r","--name-only",ref,"site","tools").trim().split("\n")
  .filter(name=>name.endsWith(".mjs"));
const files=names.map(name=>[name,git("show",ref+":"+name)]);
const worker=new Worker(new URL("./project-worker.mjs",import.meta.url));
let vm;
try{
  vm=await createKernel({worker:true,shm:true,cpus:4,memoryMiB:1024,distro:resolve("arch-next.erofs")});
  const failure=new Promise((_,reject)=>{
    worker.on("error",reject);
    vm.vsock.listen(5070,conn=>serve(conn,worker).catch(reject));
  });
  const result=await Promise.race([failure,vm.exec("bash",["-ec",
    'mkdir /tmp/search && cd /tmp/search && cat >fixture.json && LC_ALL=C python3 -c "$1"',
    "search",readFileSync(new URL("./project.py",import.meta.url),"utf8")],
    {input:JSON.stringify(files),signal:AbortSignal.timeout(90000)})]);
  if(result.exitCode!==0)throw Error(String(result.stderr).slice(-600));
  console.log(JSON.stringify({ref,...JSON.parse(result.stdout)}));
}finally{await worker.terminate();await vm?.stop()}
