// Run with Node 24, a built image + packs, and Playwright installed. No external traffic by default.
import { cpus as hostCpus, freemem } from "node:os";
import { cpuOrder, hostBusyPercent } from "./cpu-sweep.mjs";
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { performance } from "node:perf_hooks";
import { summarize, fixture } from "./browser-workload.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const { IMG = "arch.erofs", PORT = "8797", RUNS = "1", MODE = "cold", SITE = "", SCALE = "100", DPR = "1" } = process.env;
const base = "http://127.0.0.1:" + PORT;
if (!["cold","immediate","warm","return","idle"].includes(MODE) || !Number.isInteger(+RUNS) || +RUNS < 1) throw Error("Invalid MODE or RUNS");
if (SITE && !/^https?:$/.test(new URL(SITE).protocol)) throw Error("SITE must be HTTP(S)");
const useSW = process.env.SW !== "0";
if (!useSW && MODE === "return") throw Error("Return mode requires service worker caching");
for (const path of useSW ? [IMG, IMG.replace(/\.erofs$/, ".fast.pack")] : [IMG])
  if (!existsSync(root + path)) throw Error("Missing " + path);
if (useSW && ![".fast.more.pack",".more.pack"].some(ext=>existsSync(root+IMG.replace(/\.erofs$/,ext)))) throw Error("Missing browser pack");
const counts = cpuOrder(process.env.CPUS, 0);
const server = spawn(process.execPath, ["serve.mjs"], { cwd: root, env: { ...process.env, PORT, IMAGE: IMG }, stdio: ["ignore","pipe","inherit"] });
let browser;
try {
  await Promise.race([once(server.stdout,"data"), once(server,"exit").then(()=>{throw Error("Server failed to start")}), sleep(10000,null,{ref:false}).then(()=>{throw Error("Server timeout")})]);
  browser = await chromium.launch({ args: process.env.SOFT ? ["--enable-unsafe-swiftshader","--ignore-gpu-blocklist"] : ["--use-angle=metal","--enable-gpu"] });
  for (let run=0;run<+RUNS;run++) for (const cpus of cpuOrder(process.env.CPUS, run)) {
    const context = await browser.newContext({ viewport:{width:1440,height:900}, deviceScaleFactor:+DPR });
    try {
      console.log(JSON.stringify(await measure(context,run,cpus)));
    } catch (error) {
      if (counts.length === 1) throw error;
      console.log(JSON.stringify({run,requestedCpus:cpus,failed:true,error:error.name}));
      process.exitCode = 1;
    } finally { await context.close(); }
  }
} finally { server.kill(); await browser?.close(); }

async function measure(context,run,cpus) {
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.benchmarkHidden = document.hidden;
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) window.benchmarkHidden = true;
    });
  });
  const stats = async () => (await fetch(base+"/stats")).json();
  const query = new URLSearchParams({keep:"0", idle:"0", warm:["cold","return"].includes(MODE)?"0":"1", render:SCALE});
  if (!useSW) query.set("sw","0");
  if (cpus !== null) query.set("cpus", String(cpus));
  if (process.env.DEFER_LAUNCHER === "1") query.set("deferLauncher","1");
  if (SITE) query.set("relay","/wisp/"); else query.set("net","0");
  if (process.env.PROFILE) query.set("profile","200000");
  const boot = async () => {
    await page.goto(base+"/desktop?"+query);
    await page.waitForFunction(()=>window.readyMs || window.bootErr,null,{timeout:240000});
    const info = await page.evaluate(()=>({error:window.bootErr, sw:window.swOn, readyMs:window.readyMs}));
    if (info.error || (useSW && !info.sw)) throw Error(info.error || "Missing service worker");
    return info.readyMs;
  };
  if (MODE==="return") {
    await boot();
    await page.waitForFunction(()=>window.swStats?.state==="stored" || (navigator.serviceWorker.controller.postMessage({type:"stats"}),false),null,{polling:500,timeout:120000});
    await page.goto("about:blank");
  }
  const initialCPU = hostCpus();
  const before=await stats(), readyMs=await boot();
  if (MODE==="warm") await page.waitForFunction(()=>window.mark.warm,null,{timeout:120000});
  if (MODE==="idle") await sleep(30000);
  const out={run,deferLauncher:query.has("deferLauncher"),mode:MODE,image:IMG,site:SITE?new URL(SITE).hostname:"local",scale:+SCALE,dpr:+DPR,readyMs};
  Object.assign(out, {requestedCpus:cpus}, await page.evaluate(() => {
    const { cpus, cpuLimit } = window.vm.stats();
    return { actualCpus:cpus, cpuLimit:cpuLimit?.reason, hostThreads:navigator.hardwareConcurrency };
  }));
  const profile=()=>page.evaluate(()=>window.vm.profile());
  if (MODE!=="idle") {
    if (!SITE) await page.evaluate(async html=>{
      await window.sh("printf %s "+btoa(html)+" | base64 -d > /tmp/uno-bench.html");
    },fixture);
    const startProfile=process.env.PROFILE && await profile();
    await page.evaluate(()=>{
      window.samples={gaps:[],long:[],gpu:{...window.gpuStat}};
      let prev=performance.now();
      requestAnimationFrame(function tick(t){window.samples.gaps.push(t-prev);prev=t;requestAnimationFrame(tick)});
      new PerformanceObserver(l=>window.samples.long.push(...l.getEntries().map(e=>e.duration))).observe({type:"longtask"});
    });
    const target=SITE?new URL(SITE).href:"file:///tmp/uno-bench.html";
    const start=performance.now();
    await page.evaluate(url=>window.detach("chromium '"+url.replaceAll("'","'\\''")+"'"),target);
    // Distinguish a missing window from a window that never loaded the page.
    // Avoid recording URLs, titles, command lines or guest log contents.
    async function milestone(stage, wait) {
      try { return await wait(); }
      catch (error) {
        const state = await page.evaluate(() => ({
          hidden:document.hidden,
          chromium:window.tiler.windows().filter(w=>/chrom/i.test(w.appId)).map(w=>({
            untitled:!w.title || /^Untitled/.test(w.title), fixture:/UNO_/.test(w.title)
          })),
          gpu:window.gpuStat, marks:window.mark, jit:window.vm.stats()?.jit
        })).catch(()=>null);
        console.error(JSON.stringify({run,requestedCpus:cpus,stage,state}));
        throw error;
      }
    }
    await milestone("window",()=>page.waitForFunction(()=>window.tiler.windows().some(w=>/chrom/i.test(w.appId)),null,{timeout:150000}));
    out.windowMs=Math.round(performance.now()-start);
    if (!SITE) {
      const title=async re=>(await page.waitForFunction(pattern=>window.tiler.windows().find(w=>new RegExp(pattern).test(w.title))?.title,re,{timeout:90000})).jsonValue();
      await milestone("page",()=>title("UNO_READY"));
      out.fixtureMs=Math.round(performance.now()-start);
      const key=performance.now();
      await page.keyboard.press("a");
      const result=await milestone("input",()=>title("UNO_KEY_[0-9]+"));
      out.keyToTitleMs=Math.round(performance.now()-key);
      out.keyToTwoFramesMs=Number(result.match(/UNO_KEY_(\d+)/)[1]);
      out.guest=JSON.parse(result.match(/UNO_KEY_\d+ (\{.*\})/)[1]);
    } else {
      await page.waitForFunction(()=>window.tiler.windows().some(w=>/chrom/i.test(w.appId)&&w.title&&!/^(New Tab|Chromium|Untitled)/.test(w.title)),null,{timeout:120000});
      out.titleMs=Math.round(performance.now()-start);
      await sleep(10000);
    }
    const {gaps,long,gpu}=await page.evaluate(()=>({...window.samples,gpu:Object.fromEntries(Object.entries(window.gpuStat).map(([k,v])=>[k,v-window.samples.gpu[k]]))}));
    Object.assign(out,{hostFrameMs:summarize(gaps.slice(1)),hostLongTaskMs:summarize(long),gpu});
    if (startProfile) {
      const end=await profile(), totals={};
      for (const [snapshot,sign] of [[startProfile,-1],[end,1]]) for(const row of snapshot.rows)
        totals[row.comm]=(totals[row.comm]||0)+sign*row.insnSamples;
      out.samples=Object.entries(totals).sort((a,b)=>b[1]-a[1]).slice(0,12);
    }
  }
  out.hidden = await page.evaluate(() => window.benchmarkHidden);
  out.sw = useSW;
  out.hostBusyPct = hostBusyPercent(initialCPU, hostCpus());
  out.hostFreeMiB = Math.round(freemem() / 1048576);
  const after=await stats();
  out.transfers=Object.fromEntries(Object.entries(after).filter(([k])=>/\.(erofs|pack)$/.test(k)).map(([k,v])=>[k,{bytes:v.bytes-(before[k]?.bytes||0),requests:v.requests-(before[k]?.requests||0)}]));
  out.marks=await page.evaluate(()=>window.mark);
  out.guestMemoryKiB=await page.evaluate(async()=>{
    const mem=await window.sh("cat /proc/meminfo");
    return Object.fromEntries([...mem.matchAll(/^(MemTotal|MemAvailable|MemFree):\s+(\d+)/gm)].map(([,k,v])=>[k,+v]));
  });
  return out;
}
