// Fixed work inside Linux Chromium. No host JS execution for the timed runs.
import { createKernel } from "unkernel/node";
import { resolve } from "node:path";
import assert from "node:assert/strict";

const variants = {
  stock: "",
  eager: "--always-sparkplug",
  serial: "--no-concurrent-recompilation",
  early: "--invocation-count-for-turbofan=400 --invocation-count-for-maglev=100",
  combined: "--always-sparkplug --invocation-count-for-turbofan=400 --invocation-count-for-maglev=100",
};
function run() {
  const rows = Array.from({length:16000}, (_,i) => ({id:i, title:["Forest","Lake","Sky","River","Island","Moon","Meadow","Hill"][i%8]+" · "+String(i+1).padStart(5,"0")}));
  const payload = JSON.stringify(rows.slice(0,4000));
  const rounds = [];
  let check = 0;
  for (let n=0; n<4; n++) {
    const t = performance.now();
    for (const q of ["l","la","lak","lake","s","sk","sky","forest"]) {
      const hits = rows.filter(r=>r.title.toLowerCase().includes(q));
      check += hits.length + hits.at(-1).id;
    }
    const a = performance.now();
    for (let i=0; i<10; i++) {
      const data = JSON.parse(payload).filter(r=>r.id%3!==0).sort((a,b)=>(a.id*173)%4093-(b.id*173)%4093);
      for (const r of data) check = (Math.imul(check,31)+r.title.toLowerCase().length+r.id)|0;
    }
    const b = performance.now();
    let x = n;
    for (let i=0; i<1000000; i++) x=(Math.imul(x^i,16777619)+1)|0;
    check ^= x;
    rounds.push([a-t,b-a,performance.now()-b].map(Math.round));
  }
  return {rounds,check};
}
const html = '<title>start</title><script>document.title="DONE"+JSON.stringify(('+run.toString()+')())</script>';
const reference = run().check;
const modes = process.argv.slice(2);
assert.ok(modes.length && modes.every(m=>Object.hasOwn(variants,m)), "Supply a launch order");
const vm = await createKernel({distro:resolve("arch-next.erofs"),worker:true,shm:true,cpus:4,memoryMiB:2048});
async function sh(cmd,input) {
  const r = await vm.exec("bash",["-ec","export XDG_RUNTIME_DIR=/tmp/xdg; "+cmd],{input,signal:AbortSignal.timeout(120000)});
  assert.equal(r.exitCode,0,String(r.stderr).slice(-600));
  assert.doesNotMatch(String(r.stderr),/unrecognized flag|illegal value|Error: flag/i);
  return String(r.stdout);
}
try {
  await sh("mkdir -m700 /tmp/xdg; sed -i '/^--password-store=/d' ~/.config/chromium-flags.conf; echo --password-store=basic >> ~/.config/chromium-flags.conf; cat >/tmp/test.html",html);
  for (const [index,mode] of modes.entries()) {
    const flags = variants[mode] ? "--js-flags='"+variants[mode]+"'" : "";
    const start = performance.now();
    const out = await sh("chromium --headless=new --user-data-dir=/tmp/profile-"+index+" "+flags+" --dump-dom file:///tmp/test.html");
    const wall = Math.round(performance.now()-start);
    const {rounds,check} = JSON.parse(out.match(/<title>DONE(.*?)<\/title>/)?.[1]||"{}");
    assert.equal(check,reference);
    assert.equal(rounds.length,4);
    console.log(JSON.stringify({index,mode,wall,rounds,check}));
  }
} finally { vm.stop(); }
