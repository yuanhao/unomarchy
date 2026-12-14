import {readFileSync} from "node:fs";

// Isolate DOM work. In the control, discard workspace state and force a dock
// refresh on every notification, as before e3fa563's renderBar was changed.
export function shellFixture(){
  const shell=readFileSync(new URL("../site/fast-extra.mjs",import.meta.url),"utf8");
  return `<!doctype html><body><div id="bar"></div><div id="dock"></div>
<script type="module">
${shell}
const bar=document.querySelector("#bar"), el=document.querySelector("#dock");
const apps=Array.from({length:80},(_,i)=>({id:"app"+i,name:"App "+i,icon:"icon"+i}));
const pins=apps.slice(0,5).map(a=>a.id),icons={};
const wins=apps.slice(-4).map((a,key)=>({key,title:a.name,appId:a.id}));
let focused=0;
const dock=createDock({el,host:{apps:()=>apps,pinned:()=>pins,
  windows:()=>wins.map(w=>({...w,focused:w.key===focused})),
  t:(_,label)=>label,iconMap:()=>icons,iconUrl:n=>icons[n],iconsRead:()=>true,
  occupied:()=>true,fullscreen:()=>false}});
const go=()=>{}, update=workspaceBar(bar,go);
let count=0;
const observer=new MutationObserver(records=>count+=records.length);
for(const node of [bar,el]) observer.observe(node,{childList:true});
update(1,[1,9],9);dock.refresh();
const expected=document.body.firstElementChild.outerHTML+el.outerHTML;
const samples=[];
for(const cached of [false,true,false,true,true,false]){
  await new Promise(requestAnimationFrame);
  observer.takeRecords();
  const start=performance.now();
  for(let i=0;i<200;i++){
    focused=i%4;
    (cached?update:workspaceBar(bar,go))(1,[1,9],9);
    if(cached) dock.refreshWindows(); else dock.refresh();
  }
  const ms=performance.now()-start;
  samples.push({cached,ms,writes:observer.takeRecords().length,same:bar.outerHTML+el.outerHTML===expected});
}
await fetch("/result",{method:"POST",body:JSON.stringify({samples})});
</script>`;
}
