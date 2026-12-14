import {createKernel} from "unkernel/node";
import {resolve} from "node:path";
import {readFileSync} from "node:fs";
import {bulkService} from "./bulk-lab.mjs";
const rounds=Number(process.argv[2]??6);
if(!Number.isInteger(rounds)||rounds<1||rounds>24)throw Error("Invalid rounds");
const profile=process.argv[3]??"text";
if(!["text","logs","random"].includes(profile))throw Error("Invalid profile");
const vm=await createKernel({worker:true,shm:true,cpus:4,memoryMiB:1024,distro:resolve("arch-next.erofs")});
const handles=[];
try{
  const setup=await vm.exec("bash",["-ec","umask 077; truncate -s 4194304 /dev/shm/bulk-in; truncate -s 4202496 /dev/shm/bulk-out; cat >/tmp/bulk.py"],{input:readFileSync(new URL("./bulk-guest.py",import.meta.url),"utf8")});
  if(setup.exitCode)throw Error("Guest setup failed");
  const input=await vm.shm.open("bulk-in");handles.push(input);
  const output=await vm.shm.open("bulk-out");handles.push(output);
  const run=bulkService(input,output);
  const pty=await vm.spawn("bash",["-ec","stty raw -echo; exec python3 -u /tmp/bulk.py "+rounds+" "+profile],{cols:200,rows:30});
  let pending="",done=false,count=0;
  await pty.output.pipeThrough(new TextDecoderStream()).pipeTo(new WritableStream({
    async write(chunk){
      pending+=chunk;
      let end;
      while((end=pending.indexOf("\n"))>=0){
        const line=pending.slice(0,end).trim();pending=pending.slice(end+1);
        if(line==="DONE"){done=true;continue;}
        if(line.startsWith("{")){
          console.log(JSON.stringify({...JSON.parse(line),inPlace:input.inPlace}));count++;continue;
        }
        const [mode,op,size]=line.split(" ");
        if(!["native","wasm"].includes(mode)){console.error(line.slice(0,180));continue;}
        const result=await run(op,Number(size),mode);
        await pty.write(result+"\n");
      }
    }
  }),{signal:AbortSignal.timeout(240000)});
  if(!done||count!==(profile==="text"?32:8)*(rounds+1)||vm.stats().jit.failed||vm.stats().jit.refused)throw Error("Incomplete workload");
}finally{
  await Promise.allSettled(handles.map(h=>h.close()));
  await vm.stop();
}
