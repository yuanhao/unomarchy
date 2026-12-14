// Local diagnostic modules only. Keep the normal wland and kernel URLs untouched.
import { workerTiming } from "./scroll-timing.mjs";

export function measureView(src) {
  const point="presenterFor(s).present(ev);";
  if(src.split(point).length!==2) throw Error("Presenter changed");
  return src.replace(point,`{
    const t=performance.now();
    const renderer=presenterFor(s);
    renderer.present(ev);
    const metrics=window.gpuStat;
    if(metrics && ev.format==="gpu" && ev.image) {
      metrics[renderer.kind]=(metrics[renderer.kind]||0)+1;
      metrics.presentMs=(metrics.presentMs||0)+performance.now()-t;
      metrics.pixels=(metrics.pixels||0)+ev.width*ev.height;
      let area=0;
      for(let i=0;i<ev.damage.length;i+=4) area+=ev.damage[i+2]*ev.damage[i+3];
      metrics.dirty=(metrics.dirty||0)+Math.min(area,ev.width*ev.height);
    }
  }`);
}

export function timedWorker(src,channel,mode) {
  if (!/^[a-f0-9]{32}$/.test(channel)) throw Error("Invalid channel");
  const v2=/\b(?:pl|d)\(`KW_JIT_V2`\)/g;
  if(src.match(v2)?.length!==3) throw Error("Unexpected JIT layout");
  if(mode==="v2") src=src.replace(v2,"`1`");
  const fn=workerTiming.toString().replace(/\s+/g," ").replaceAll('"',"`");
  const hook="("+fn+")(new BroadcastChannel(`"+channel+"`),crypto.randomUUID())";
  for(const [point,n] of [["M.attach(I)",2],["this.jit.attach(d)",1]]) {
    if(src.split(point).length!==n+1) throw Error("Worker changed");
    src=src.replaceAll(point,()=>point+","+hook);
  }
  return src;
}
