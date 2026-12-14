import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext, Script } from "node:vm";
import { phaseDelta } from "../tools/scroll-profile.mjs";
import { withWebSampler, withBaseThreshold } from "../tools/web-sampler.mjs";
import { scrollFixture } from "../tools/browser-workload.mjs";

test("profile snapshots remove startup work and combine repeated file names", () => {
  function snap(n) {
    return {gpu:{images:n},jit:{enabled:true,compiled:2*n},profile:{
      totals:{user:3*n},perCpu:[{user:3*n}],comms:[{comm:"chromium",user:3*n,kernel:1}],
      rows:[{tiers:{compiled:n,decoded:2*n}}],sites:[{path:"/bin/chrome",off:"0x110",timeSamples:n}],
      files:[{path:"/bin/chrome",timeSamples:n},{path:"/bin/chrome",timeSamples:2*n}]
    }};
  }
  const a=snap(3), b=snap(5);
  assert.deepEqual(phaseDelta(a,b),{gpu:{images:2},jit:{compiled:4},totals:{user:6},cpu:[6],
    tiers:{compiled:2,decoded:4},files:[["chrome",6]],comms:[["chromium",6]],sites:[["chrome+0x110",2]]});
  delete a.profile;
  assert.deepEqual(phaseDelta(a,b),{gpu:{images:2},jit:{compiled:4}});
});

test("development sampler and cost pin match the installed kernel and reject unknown layouts", () => {
  const src=readFileSync(new URL("../node_modules/unkernel/dist/web.mjs",import.meta.url),"utf8");
  for (const mode of [src,withBaseThreshold(src)]) {
    const patched=withWebSampler(mode);
    const worker=JSON.parse(patched.match(/inlineWorkerUrl\(("(?:[^"\\]|\\.)*")\)/)[1]);
    assert.match(worker,/spawnSampler:function spawnSampler/);
    new Script(worker);
    if (mode!==src) assert.doesNotMatch(patched,/KW_JIT_COST/);
    assert.throws(()=>withWebSampler(patched));
  }
  assert.throws(()=>withBaseThreshold("different worker"));
});

test("scroll passes wait for a key and return to origin with 120 intervals", () => {
  let key, frame;
  const document={body:{append(){},offsetHeight:32000},createElement:()=>({})};
  const page={document,performance:{now:()=>1},devicePixelRatio:2,scrollY:0,
    addEventListener:(event,fn)=>{key=fn;},requestAnimationFrame:fn=>{frame=fn;},
    scrollBy:(x,y)=>{page.scrollY+=y;}};
  runInNewContext(scrollFixture.split("<script>")[1].split("</script>")[0],page);
  assert.equal(document.title,"LOADED");
  assert.equal(frame,undefined);
  for(let i=1;i<=4;i++) {
    key();
    for(let n=1;n<=121;n++) frame(n*17);
    const [stage,json]=document.title.split(" ");
    assert.equal(stage,"END"+i);
    const result=JSON.parse(json);
    assert.equal(result.sum,59628255);
    assert.equal(result.frame.count,120);
    assert.equal(result.y,i%2?2904:0);
  }
});

test("same-length modules need exact equality, including bytes in the middle", async () => {
  const { moduleCensus } = await import("../tools/jit-reuse.mjs");
  const census = moduleCensus();
  const a = Uint8Array.of(1,2,3);
  census.add("A",a);
  census.add("B",Uint8Array.of(1,0,3));
  census.add("A",a.slice());
  census.add("B",a.slice());
  census.add("B",a.slice());
  census.add("C",a.slice());
  assert.deepEqual(census.snapshot(),{modules:6,bytes:18,unique:2,local:2,cross:2,
    localBytes:6,crossBytes:6,workers:3});
  assert.throws(()=>census.add("bad",new Uint8Array()));
});

test("trace wraps all copies of the pinned compile path and fails closed on drift", async () => {
  const { traceModules } = await import("../tools/jit-reuse.mjs");
  const source = readFileSync(new URL("../node_modules/unkernel/dist/web.mjs",import.meta.url),"utf8");
  const id = "a".repeat(32);
  for (const mode of [source,withBaseThreshold(source)]) {
    const patched = traceModules(withWebSampler(mode),id);
    assert.equal(patched.split(id).length,4);
    const worker = JSON.parse(patched.match(/inlineWorkerUrl\(("(?:[^"\\]|\\.)*")\)/)[1]);
    new Script(worker);
    assert.throws(()=>traceModules(patched,id));
  }
  assert.throws(()=>traceModules(source,"invalid"));
  assert.throws(()=>traceModules("unrecognized",id));
});

test("test server leaves the ordinary desktop and vendor worker alone", async () => {
  const { serveProbe } = await import("../tools/scroll-server.mjs");
  const res = { writeHead(){}, end(body){ this.body=body; } };
  for (const path of ["/desktop","/fast.mjs","/vendor/unkernel/web.mjs"])
    assert.equal(serveProbe(path,res,{}),false);
  assert.equal(serveProbe("/scroll-test",res,{}),true);
  assert.match(res.body,/scroll-probe\.mjs[\s\S]*scroll-fast\.mjs/);
  assert.equal(serveProbe("/scroll-fast.mjs",res,{}),true);
  assert.match(res.body,/\/vendor\/unkernel\/scroll-web\.mjs/);
});

test("SMP counter build validates and replaces only the diagnostic worker URL", async () => {
  const { countedKernel, countedWorker, handlers } = await import("../tools/dispatch-counters.mjs");
  const kernel = new WebAssembly.Module(await countedKernel());
  assert.equal(handlers.length,90);
  assert.equal(new Set(handlers).size,90);
  assert.equal(handlers[36],"ldr64_i");
  assert.ok(WebAssembly.Module.exports(kernel).some(e=>e.name==="opCounts" && e.kind==="memory"));
  assert.equal(WebAssembly.Module.imports(kernel).filter(e=>e.kind==="memory").length,1);
  const src=readFileSync(new URL("../node_modules/unkernel/dist/web.mjs",import.meta.url),"utf8");
  const patched=countedWorker(withWebSampler(src),"b".repeat(32));
  assert.match(patched,/scroll-counted\.wasm/);
  const worker=JSON.parse(patched.match(/inlineWorkerUrl\(("(?:[^"\\]|\\.)*")\)/)[1]);
  new Script(worker);
  assert.throws(()=>countedWorker("other","a".repeat(32)));
  const snap=ops=>({gpu:{},jit:{},ops});
  assert.deepEqual(phaseDelta(snap({mov:3}),snap({mov:7,add_i:2})).ops,{mov:4,add_i:2});
});
