// node --experimental-wasm-jspi --import ./tools/pair-worker.mjs tools/bench-pairs.mjs
import { countedKernel, handlers } from "./dispatch-counters.mjs";
import { createKernel } from "unkernel/node";
import { resolve } from "node:path";
import { fixture } from "./browser-workload.mjs";
const bus = new BroadcastChannel(process.env.UNO_PAIRS = crypto.randomUUID());
const memories = new Map();
bus.onmessage = ({data}) => memories.set(data.id,new BigUint64Array(data.buffer,8,90*128));
function snapshot() {
  if (memories.size !== 4) throw Error("Expected four workers, got "+memories.size);
  return new Map([...memories].map(([id,counts])=>[id,counts.slice()]));
}
const vm = await createKernel({kernel:Uint8Array.from(await countedKernel({pairs:true})),
  distro:resolve("arch-next.erofs"),worker:true,shm:true,cpus:4,memoryMiB:2048 });
async function sh(cmd,input) {
  const r = await vm.exec("bash",["-c","export XDG_RUNTIME_DIR=/tmp/xdg; "+cmd],{input,signal:AbortSignal.timeout(150000)});
  if (r.exitCode) throw Error(String(r.stderr).slice(-600));
  return String(r.stdout);
}
try {
  const v8 = process.argv.includes("--v8") ? await import("./v8-workload.mjs") : null;
  const html = v8 ? v8.html : fixture.split("const gaps=")[0] + 'document.title="DONE"+JSON.stringify(result);</script>';
  await sh("mkdir -m700 /tmp/xdg; sed -i '/^--password-store=/d' ~/.config/chromium-flags.conf; echo --password-store=basic >> ~/.config/chromium-flags.conf; cat >/tmp/test.html",html);
  const a = snapshot();
  const dom = await sh("chromium --headless=new --dump-dom file:///tmp/test.html");
  const b = snapshot();
  const result = JSON.parse(dom.match(/<title>DONE(.*?)<\/title>/)?.[1] || "null");
  if (v8 ? result?.check !== v8.reference : result?.sum !== 59628255 || !(result.height>0)) throw Error("Incomplete workload");
  const rows = [];
  for (const [i,first] of handlers.entries()) for (const [j,second] of handlers.entries()) {
    const k = i*128+j;
    let count = 0;
    for (const [id,counts] of b) count += Number(counts[k]-a.get(id)[k]);
    if (count) rows.push([first,second,count]);
  }
  rows.sort((a,b)=>b[2]-a[2]);
  console.log("first,second,count");
  for (const row of rows) console.log(row.join(","));
} finally { bus.close(); vm.stop(); }
