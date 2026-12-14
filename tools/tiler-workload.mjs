import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";

export function exercise(createTiler, rounds, verify=false){
  const container=document.createElement("div");
  container.style.cssText="width:960px;height:640px;position:relative";
  document.body.append(container);
  let changes=0,reads=0;
  const trace=[];
  const log=name=>(...args)=>{if(verify) trace.push([name,...args]);};
  const t=createTiler({container,onChange(){
    changes++;
    const occupied=t.occupied();
    t.windows();
    const here=t.hasWindows?t.hasWindows():t.windows().some(w=>w.ws===t.workspace());
    if(here!==occupied.includes(t.workspace()))throw Error("occupancy mismatch");
  }});
  t.attach({engine:{setVisible:log("visible"),setWindowPosition:log("position"),setTiled:log("size")},
    windows(){reads++;return []},input:{focus:log("focus"),blur:log("blur")}});
  const wins=Array.from({length:8},(_,i)=>({key:i+1,surface:i+1,conn:1,element:document.createElement("div")}));
  function snapshot(){
    if(!verify)return;
    trace.push([t.workspace(),t.occupied(),container.className,t.windows().map(w=>{
      const f=t.frame(w.key),s=f.style;
      return [w.key,w.focused,f.className,s.left,s.top,s.width,s.height,s.display];
    })]);
  }
  for(const w of wins){t.mount(w,w.key<=5?1:2);snapshot()}
  if(verify){
    t.focusKey(3); t.focusKey(3); t.toggleFloating(); snapshot();
    t.resize(23,7); snapshot(); t.toggleFloating(); snapshot();
    t.fullscreen("fullscreen"); snapshot(); t.go(2); snapshot(); t.go(1);
    t.fullscreen("fullscreen"); t.moveTo(2); snapshot(); t.unmount(wins[2]); snapshot();
    t.go(3); snapshot(); t.go(1); snapshot();
  }
  changes=reads=0;
  const start=performance.now();
  for(let i=0;i<rounds;i++){
    t.cycle(); snapshot(); t.resize(i%2?-4:4,0); snapshot();
    t.go(2); snapshot(); t.go(1); snapshot(); t.layout(); snapshot();
  }
  const ms=performance.now()-start;
  container.remove();
  return {ms,changes,reads,trace};
}

export function tilerFixture(){
  const root=new URL("../",import.meta.url);
  const old=execFileSync("git",["show","da17cf19eb3056a1c13e62e8f997d181123db450:site/fast-wm.mjs"],{cwd:root,encoding:"utf8"});
  const current=readFileSync(new URL("site/fast-wm.mjs",root),"utf8");
  const wrap=s=>"(()=>{"+s.split("// Omarchy's bindings files")[0].replaceAll("export ","")+";return createTiler})()";
  return `<!doctype html><style>.tile{position:absolute}</style><body><script type=module>
  const run=${exercise}, versions=[${wrap(old)},${wrap(current)}];
  try{
    const [a,b]=versions.map(v=>JSON.stringify(run(v,3,true).trace));
    if(a!==b) throw Error("Tiler traces diverged at "+Array.from(a).findIndex((c,i)=>b[i]!==c));
    versions.forEach(v=>run(v,5));
    const samples=[0,1,1,0,0,1,1,0].map(version=>{
      const {ms,reads,changes}=run(versions[version],20);
      return {version,ms,reads,changes};
    });
    await fetch("/result",{method:"POST",body:JSON.stringify({samples})});
  }catch(e){await fetch("/result",{method:"POST",body:JSON.stringify({error:String(e)})})}
  </script>`;
}
