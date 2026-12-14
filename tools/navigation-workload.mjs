import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";

async function navigate(api, verify){
  const samples={},trace=[];
  const host={takeFocus(){},restoreFocus(){},t:(_,label)=>label,iconUrl:()=>"",version:id=>"v"+id};
  const items=Array.from({length:400},(_,i)=>({id:String(i),label:"Item "+i,value:String(i)}));
  const panel=()=>document.body.appendChild(document.createElement("section"));
  function measure(name,root,ui,key,n){
    const observer=new MutationObserver(()=>{});
    observer.observe(root,{childList:true});
    const start=performance.now();
    for(let i=0;i<n;i++)ui.key({key});
    const ms=performance.now()-start;
    const mutations=observer.takeRecords().length;
    observer.disconnect();
    samples[name]={ms,mutations};
    trace.push([name,root.querySelector(".cur,.sel")?.dataset.i,root.children.length]);
  }
  const el=panel();
  const list=api.createList({el,host});
  let picked;
  list.open({grid:true,items,onPick:it=>picked=it.value});
  measure("grid",el.querySelector(".body"),list,"ArrowRight",24);
  list.key({key:"Enter"});
  if(picked!=="24") throw Error("Wrong grid pick");
  const history=items.slice(0,100);
  list.open({pane:true,items:history,canOpen:it=>Number(it.value)%2===1,onPick:it=>picked=it.value,
    onDelete:it=>history.splice(history.indexOf(it),1)});
  measure("clipboard",el.querySelector(".body"),list,"ArrowDown",24);
  if(verify){
    const preview=()=>trace.push([el.querySelector(".prev").textContent,el.querySelector('[data-a="open"]').style.display]);
    preview();
    el.querySelector('[data-i="3"]').dispatchEvent(new PointerEvent("pointermove",{bubbles:true}));
    preview();list.key({key:"Delete"});preview();list.key({key:"End"});preview();
    list.key({key:"Home"});list.paste("Item 6");preview();list.key({key:"PageDown"});preview();
    list.key({key:"Escape"});preview();
  }
  list.close();
  const appEl=panel();
  const app=api.createAppGrid({el:appEl,host:{...host,apps:async()=>items},search:{
    sortedEntries:(values,q)=>values.filter(a=>a.label.includes(q)).map(entry=>({entry})),entryName:e=>e.label}});
  app.open();await Promise.resolve();
  measure("apps",appEl.querySelector(".grid"),app,"ArrowRight",80);
  if(verify){
    app.paste("Item 39");await Promise.resolve(); app.key({key:"ArrowRight"});
    trace.push(appEl.querySelector(".cur")?.textContent);
  }
  app.close();
  const menuEl=panel();
  const menu=api.createMenu({el:menuEl,host,sources:{},model:{
    applyTranslations:x=>x,mergeMenuSources:()=>({items:{},itemOrder:[]}),guardScript:()=>"",dmenuSelections:()=>[]}});
  menu.open({mode:"select",options:items.map(x=>x.label)});
  measure("menu",menuEl.querySelector(".row").parentNode,menu,"ArrowDown",80);
  if(verify) {
    menu.key({key:"ArrowUp"});
    trace.push(menuEl.querySelector(".cur")?.textContent);
  }
  el.remove();appEl.remove();menuEl.remove();
  return {samples,trace};
}

export function navigationFixture(){
  const cwd=new URL("../",import.meta.url);
  function source(old){
    const read=name=>old?execFileSync("git",["show","47df4ddf3b2b0fe290e99fca17f0496554406fff:site/"+name],{cwd,encoding:"utf8"}):
      readFileSync(new URL("site/"+name,cwd),"utf8");
    const code=["fast-unavailable.mjs","fast-menu.mjs","fast-extra.mjs","fast-apps.mjs"].map(read).join("\n")
      .replace(/^import .*$/gm,"").replace(/^export /gm,"");
    return "(()=>{"+code+"\nreturn {createList,createMenu,createAppGrid}})()";
  }
  return `<!doctype html><style>section{width:900px;height:500px;overflow:auto}.body,.gridbox{max-height:300px;overflow:auto}.grid{display:grid;grid-template-columns:repeat(10,1fr)}</style><body><script type=module>
  try{
    const navigate=${navigate}, versions=[${source(true)},${source(false)}],samples=[];
    const a=await navigate(versions[0],true),b=await navigate(versions[1],true);
    if(JSON.stringify(a.trace)!==JSON.stringify(b.trace))throw Error("State diverged "+JSON.stringify([a.trace,b.trace]));
    for(const version of [0,1,1,0,0,1,1,0]){
      const result=await navigate(versions[version],false);
      samples.push({version,...result.samples});
    }
    await fetch("/result",{method:"POST",body:JSON.stringify({samples,trace:a.trace})});
  }catch(e){await fetch("/result",{method:"POST",body:JSON.stringify({error:String(e)+" "+e.stack})})}
  </script>`;
}
