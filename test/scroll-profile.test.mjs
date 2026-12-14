import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext, Script } from "node:vm";
import { phaseDelta } from "../tools/scroll-profile.mjs";
import { withWebSampler, withPinnedCost } from "../tools/web-sampler.mjs";
import { scrollFixture, transitionFixture } from "../tools/browser-workload.mjs";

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
  for (const mode of [src,withPinnedCost(src,"base"),withPinnedCost(src,"late")]) {
    const patched=withWebSampler(mode);
    const worker=JSON.parse(patched.match(/inlineWorkerUrl\(("(?:[^"\\]|\\.)*")\)/)[1]);
    assert.match(worker,/spawnSampler:function spawnSampler/);
    new Script(worker);
    if (mode!==src) assert.doesNotMatch(patched,/KW_JIT_COST/);
    assert.throws(()=>withWebSampler(patched));
  }
  assert.throws(()=>withPinnedCost("different worker","late"));
  assert.throws(()=>withPinnedCost(src,"invalid"));
  assert.notEqual(withPinnedCost(src,"late"),withPinnedCost(src,"base"));
});

test("scroll passes wait for a key and return to origin with 120 intervals", () => {
  let key, frame;
  const document={body:{append(){},offsetHeight:32000},createElement:()=>({})};
  const page={document,performance:{now:()=>1},devicePixelRatio:1.6625,scrollY:0,
    addEventListener:(event,fn)=>{key=fn;},requestAnimationFrame:fn=>{frame=fn;},
    scrollTo:(x,y)=>{page.scrollY=Math.round(y*page.devicePixelRatio)/page.devicePixelRatio;}};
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
    assert.ok(Math.abs(result.y-(i%2?2904:0))<1);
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
  for (const mode of [source,withPinnedCost(source,"base"),withPinnedCost(source,"late")]) {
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
  const pairs = new WebAssembly.Module(await countedKernel({ pairs:true }));
  assert.ok(WebAssembly.Module.exports(pairs).some(e=>e.name==="opCounts" && e.kind==="memory"));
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

test("host image gap overlap requires at least 50 ms per CPU", async () => {
  const { timingSummary } = await import("../tools/scroll-timing.mjs");
  const gaps=[[[0,125]],[[50,150]]];
  assert.deepEqual(timingSummary(0,200,[0,100,170],gaps),{
    aligned:true,longestMs:100,long:{count:1,any:1,all:1},short:{count:1,any:1,all:0},
    worstWorkerGap:[100,125]
  });
  for(const times of [[],[1],[2,1],[-1,2],[1,201],[1,NaN]])
    assert.deepEqual(timingSummary(0,200,times,gaps),{aligned:false});
});

test("phase deltas separate cold slow-path counters from decoded operations", async () => {
  const { counterNames } = await import("../tools/dispatch-counters.mjs");
  assert.equal(counterNames[128+36],"slow_ldr64_i");
  const base={jit:{},gpu:{},ops:{ldr64_i:7},slow:{}};
  const result=phaseDelta(base,{...base,ops:{ldr64_i:42},slow:{ldr64_i:1}});
  assert.deepEqual(result.slow,{ldr64_i:1});
  assert.deepEqual(result.ops,{ldr64_i:35});
});

test("worker timing probe exports counts, records delayed ticks and stops cleanly", async () => {
  const { workerTiming } = await import("../tools/scroll-timing.mjs");
  const messages = [], bus = {postMessage: row => messages.push(row)};
  let clock = 0, tick;
  const mem = {buffer:new ArrayBuffer(2048)};
  new BigUint64Array(mem.buffer)[164] = 128n;
  runInNewContext("("+workerTiming.toString()+")(bus,'cpu',mem)", {
    bus,mem,performance:{timeOrigin:1000,now:()=>clock},
    setInterval(fn){tick=fn;return 1;},clearInterval(){tick=null;}
  });
  const request = (request,monitor) => bus.onmessage({data:{request,monitor}});
  request("begin",true);
  clock=25;tick();
  clock=200;tick();
  request("end",false);
  assert.equal(messages[1][2][164],128);
  assert.equal(JSON.stringify(messages[1][3]),"[[1025,1200]]");
  assert.equal(tick,null);
  request("again",true);
  request("stop",false);
  assert.equal(tick,null);
  assert.equal(messages.length,3);
});

test("live scale fixture reports the reading position on each density change", () => {
  let change, frame;
  const document={body:{append(){},offsetHeight:37053},createElement:()=>({}),
    elementFromPoint:()=>({textContent:"Frame benchmark 158"})};
  const page={document,performance:{now:()=>1},devicePixelRatio:2.375,
    scrollTo:(x,y)=>{page.scrollY=y;},requestAnimationFrame:fn=>{frame=fn;},
    matchMedia:query=>({addEventListener(event,fn,opts){
      assert.equal(query,"(resolution: "+page.devicePixelRatio+"dppx)");
      assert.equal(event,"change");
      assert.equal(opts.once,true);
      change=fn;
    }})};
  runInNewContext(transitionFixture.split("<script>")[1].split("</script>")[0],page);
  for (const [i,dpr] of [2.375,1.6625,2.375].entries()) {
    page.devicePixelRatio=dpr;
    if (i) change();
    frame();
    frame();
    assert.equal(document.title,"SCALE"+i+" "+JSON.stringify({
      dpr,y:2904,height:37053,row:"Frame benchmark 158",sum:59628255
    }));
  }
});

test("pipeline measures submitted damage separately from full texture area", async () => {
  const {measureView}=await import("../tools/pipeline.mjs");
  const source=readFileSync(new URL("../node_modules/wland/dist/view.mjs",import.meta.url),"utf8");
  assert.match(measureView(source),/metrics\.dirty/);
  assert.throws(()=>measureView(""),/Presenter changed/);
  const metrics={};
  let calls=0;
  const page={performance:{now:()=>1},window:{gpuStat:metrics},s:{},
    presenterFor:()=>({kind:"2d",present(){calls++;}}),
    ev:{format:"gpu",image:{},width:100,height:100,damage:[0,0,10,5,50,50,20,20]}};
  const present=measureView("presenterFor(s).present(ev);");
  runInNewContext(present,page);
  assert.equal(metrics.dirty,450);
  assert.equal(metrics.pixels,10000);
  page.ev.image=null;
  runInNewContext(present,page);
  assert.equal(metrics["2d"],1);
  assert.equal(calls,2);
});

test("pipeline uses the pinned JIT layout and separate timing probes on every worker", async () => {
  const {timedWorker}=await import("../tools/pipeline.mjs");
  const src=readFileSync(new URL("../node_modules/unkernel/dist/web.mjs",import.meta.url),"utf8");
  const id="f".repeat(32);
  assert.throws(()=>timedWorker("",id,"stock"),/JIT layout/);
  assert.throws(()=>timedWorker(src,"","stock"),/channel/);
  const stock=timedWorker(src,id,"stock"), v2=timedWorker(src,id,"v2");
  assert.equal(stock.split(id).length,4);
  assert.equal(stock.split("KW_JIT_V2").length,4);
  assert.ok(!v2.includes("KW_JIT_V2"));
});
