// Offline guest Chromium. Compare tiering policies on identical cold profiles.
import { createKernel } from "unkernel/node";
import { resolve } from "node:path";

function workload() {
  const rows=Array.from({length:4000},(_,i)=>({id:i,title:"Item "+i,rank:(i*173)%4093}));
  const payload=JSON.stringify(rows);
  const rounds=[];
  let check=0;
  for(let n=0;n<4;n++){
    const t=performance.now();
    for(let i=0;i<10;i++){
      const items=JSON.parse(payload).filter(row=>row.rank%3!==0).sort((a,b)=>a.rank-b.rank);
      for(const row of items) check=(check+row.title.toLowerCase().length+row.id)|0;
    }
    const mid=performance.now();
    let x=n;
    for(let i=0;i<1000000;i++) x=(Math.imul(x^i,16777619)+1)|0;
    check^=x;
    rounds.push([Math.round(mid-t),Math.round(performance.now()-mid)]);
  }
  return {rounds,check};
}
const html='<title>start</title><script>document.title="DONE"+JSON.stringify(('+workload.toString()+')())</script>';
const reference=workload().check;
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
