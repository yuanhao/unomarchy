// Local-only diagnostic routes. Never rewrite the dependency on disk.
import { randomBytes } from "node:crypto";
import { traceModules } from "./jit-reuse.mjs";
import { readFileSync } from "node:fs";
import { buildSync } from "esbuild";
import { fileURLToPath } from "node:url";
import { withPinnedCost, withWebSampler } from "./web-sampler.mjs";

const read = path => readFileSync(new URL(path,import.meta.url), "utf8");
const mode = process.env.JIT_COST ?? "auto";
if (!["auto","base","late"].includes(mode)) throw Error("Use JIT_COST=auto, base or late");
const channel = process.env.JIT_REUSE === "1" ? randomBytes(16).toString("hex") : "";
const dispatch = process.env.JIT_DISPATCH === "1" ? randomBytes(16).toString("hex") : "";
if (dispatch && channel) throw Error("Run dispatch and reuse probes separately");
const pipeline=process.env.PIPELINE === "1" ? randomBytes(16).toString("hex") : "";
if (pipeline && (dispatch || channel || mode!=="auto")) throw Error("Use PIPELINE alone");
const counters = dispatch && await import("./dispatch-counters.mjs");
const bundleProbe = bus => buildSync({
  entryPoints:[fileURLToPath(new URL("./scroll-probe.mjs", import.meta.url))],
  define:{__DISPATCH__:JSON.stringify(bus),__HANDLERS__:JSON.stringify(counters.counterNames || []),__CENSUS__:JSON.stringify(channel),__JIT_COST__:JSON.stringify(mode)},
  bundle:true, write:false, format:"esm"
}).outputFiles[0].text;
const worker = read("../node_modules/unkernel/dist/web.mjs");
const diagnostic = withWebSampler(mode === "auto" ? worker : withPinnedCost(worker,mode));
// Start the receiver before the first CPU worker. Keep the traced module
// private to the disposable test page, even while the server is running.
const html = read("../site/fast.html").replace(
  '<script type="module" src="/fast.mjs">',
  '<script type="module" src="/scroll-probe.mjs"></script><script type="module" src="/scroll-fast.mjs">'
);
const shell = read("../site/fast.mjs")
  .replaceAll("/vendor/unkernel/web.mjs","/vendor/unkernel/scroll-web.mjs")
  .replace("if (img) gpuStat.images++;", "if (img) {gpuStat.images++; window.scrollImages?.push(performance.timeOrigin + performance.now());}")
  .replace("profile: { insns:", "profile: { hz: 250, insns:");
if (!html.includes("/scroll-fast.mjs") || !shell.includes("scroll-web.mjs") || !shell.includes("scrollImages"))
  throw Error("Scroll probe entry point changed");
const routes = new Map([
  ["/scroll-test", ["text/html", html]],
  ["/scroll-probe.mjs", ["text/javascript", bundleProbe(dispatch)]],
  ["/vendor/unkernel/scroll-web.mjs", ["text/javascript", dispatch ? counters.countedWorker(diagnostic,dispatch) : channel ? traceModules(diagnostic,channel) : diagnostic]],
  ["/scroll-fast.mjs", ["text/javascript", shell]]
]);
if (dispatch) routes.set("/vendor/unkernel/scroll-counted.wasm", ["application/wasm", await counters.countedKernel()]);
if (pipeline) {
  routes.set("/web-smoke", ["text/html", read("../site/fast.html").replace(
    '<script type="module" src="/fast.mjs">',
    '<script type="module" src="/web-smoke.mjs"></script><script type="module" src="/fast.mjs">')]);
  routes.set("/web-smoke.mjs", ["text/javascript",read("./web-smoke.mjs")]);
  const { timedWorker, measureView }=await import("./pipeline.mjs");
  const js=(path,body)=>routes.set(path,["text/javascript",body]);
  js("/pipeline-probe.mjs",bundleProbe(pipeline));
  const wl="/vendor/wland/", uk="/vendor/unkernel/";
  js(wl+"pipeline-view.mjs",measureView(read("../node_modules/wland/dist/view.mjs")));
  js(wl+"pipeline-client.mjs",read("../node_modules/wland/dist/client.mjs").replaceAll('"./view.mjs"','"./pipeline-view.mjs"'));
  for(const name of ["stock","canvas","v2","raster"]) {
    const file="/pipeline-"+name+".mjs";
    routes.set("/pipeline-"+name,["text/html",html.replace("/scroll-fast.mjs",file).replace("/scroll-probe.mjs","/pipeline-probe.mjs")]);
    js(uk+"pipeline-"+name+".mjs",timedWorker(diagnostic,pipeline,name));
    js(file,shell.replaceAll(uk+"scroll-web.mjs",uk+"pipeline-"+name+".mjs")
      .replace(wl+"client.mjs",wl+"pipeline-client.mjs")
      .replace("createWland({",name==="canvas" ? 'createWland({ webgl: "never",' : "createWland({"));
  }
}
export function serveProbe(path, res, headers) {
  const route = routes.get(path);
  if (!route) return false;
  res.writeHead(200, {...headers,"content-type":route[0],"cache-control":"no-store"});
  res.end(route[1]);
  return true;
}
