import {readFileSync} from "node:fs";
import {installWasiGzip,installWasiSearch} from "./wasi-lab.mjs";
import {createKernel,serveWasiPrograms} from "unkernel/node";
import {resolve} from "node:path";
import {openAsBlob} from "node:fs";
import {createHash} from "node:crypto";
import {agents,agentFiles} from "./agent-files.mjs";
import {rpcSession} from "./snapshot-session.mjs";


const dir=process.argv[3];
const file=await openAsBlob(resolve(process.argv[2],"pi"));
const hash=createHash("sha256");
for await(const chunk of file.stream()) hash.update(chunk);
if(file.size!==agents.pi[0] || hash.digest("hex")!==agents.pi[1]) throw Error("Unexpected Pi build");
const vm=await createKernel({worker:true,shm:true,cpus:4,memoryMiB:1024,
  distro:resolve("arch-next.erofs"),mounts:{"/mnt/agents":{fs:agentFiles([["pi",file]]).fs,readOnly:true}}});
try{
  await installWasiGzip(vm,serveWasiPrograms,readFileSync(resolve(dir,"gzip-wasm32-wasi")));
  await installWasiSearch(vm,readFileSync(resolve(dir,"search-wasm32-wasi")));
  const cmd="stty -echo; mkdir -p /home/user/runtime/work; cd /home/user/runtime/work; "+
    "exec env -i HOME=/home/user/runtime TERM=xterm PATH=/usr/local/bin:/usr/bin:/bin LANG=C.UTF-8 "+
    "SHELL=/bin/bash USER=user PI_SKIP_VERSION_CHECK=1 /mnt/agents/pi --mode rpc --no-session";
  const rpc=rpcSession(await vm.spawn("bash",["-ec",cmd],{cols:100,rows:30}));
  const session=(await rpc("get_state")).sessionId;
  async function check(command,expected){
    const r=await rpc("bash",{command,excludeFromContext:true});
    if(r.exitCode!==0 || r.cancelled || r.output.trim()!==expected)
      throw Error("Failed "+command.slice(0,30)+" "+JSON.stringify(r).slice(0,180));
  }
  await check(`git init -q && python3 - <<'PY'
with open("project.ts","w") as f:
    for i in range(65536):
        f.write("export const item_%05d = { hash: '%08x', status: '%s' };\\n" % (i, i*2654435761 & 0xffffffff, 'pending' if i%1024==0 else 'complete'))
PY
git add project.ts && wc -l <project.ts`,"65536");
  const control=process.argv.includes("--against-mixed")?"mixed":"stock";
  const dual=control==="mixed"||process.argv.includes("--dual");
  const candidate=dual?"dual":process.argv.includes("--mixed")?"mixed":"wasi";
  const order=process.argv.includes("--reverse")?[candidate,control]:[control,candidate];
  for(let turn=0;turn<=4;turn++)for(const mode of turn%2?order.toReversed():order){
    const search=mode==="wasi"?"/tmp/uno-search -c":"LC_ALL=C grep -aFc";
    const zip=mode!=="stock"?"/tmp/uno-gzip":"gzip -n -6 -c";
    const decode=mode==="dual"?"/tmp/uno-gzip -d":"gzip -dc";
    const row={turn,mode};
    for(const [key,command,expected] of [
      ["search",search+" pending < project.ts","64"],
      ["archive",zip+" < project.ts > project.gz",""],
      ...(dual?[["decode",`set -o pipefail; ${decode} < project.gz | cmp - project.ts`,""]]:[]),
      ["workflow",`set -eo pipefail
test "$(${search} pending < project.ts)" = 64
sed -i '1s/pending/revised/' project.ts
test "$(${search} pending < project.ts)" = 63
${zip} < project.ts > revised.gz
${dual?decode+" <":"gzip -dc"} revised.gz | cmp - project.ts
git diff --numstat
git checkout -- project.ts`,"1\t1\tproject.ts"]]){
      const start=performance.now();
      await check(command,expected);
      row[key]=+(performance.now()-start).toFixed(2);
      if(key==="archive")await check("set -o pipefail; gzip -dc project.gz | cmp - project.ts","");
    }
    if(!session || (await rpc("get_state")).sessionId!==session)throw Error("Lost Pi session");
    console.log(JSON.stringify(row));
  }
}finally{await vm.stop()}
