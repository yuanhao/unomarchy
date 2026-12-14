import test from "node:test";
import assert from "node:assert/strict";
import {workspaceBar,createDock} from "../site/fast-extra.mjs";
import {terminalProbe,quantile} from "../tools/runtime-probe.mjs";
import {yieldKernel} from "../tools/arm-yield.mjs";

test("nearest-rank latency and malformed samples",()=>{
  assert.equal(quantile([9,2,3,1],.5),2);
  assert.equal(quantile([9,2,3,1],.95),9);
  for(const a of [[],[-1],[NaN]]) assert.throws(()=>quantile(a,.95));
});
test("raw terminal requires a transformed reply and serial input",async()=>{
  for(const echo of [false,true]){
    let send;
    const output=new ReadableStream({start(c){send=s=>c.enqueue(new TextEncoder().encode(s));}});
    const term=terminalProbe({output,ended:new Promise(()=>{}),async write(s){send(echo?s:s.toUpperCase())}});
    send("!");
    await term.ready;
    const pending=term.key();
    assert.throws(()=>term.key());
    if(echo) await assert.rejects(pending,/Unexpected/);
    else assert.ok(await pending>=0);
  }
});
test("yield experiment refuses unknown intervals",async()=>{
  await assert.rejects(yieldKernel(0),/Unsupported/);
});
test("workspace and dock updates keep unchanged controls and invalidate stale content",t=>{
  let nodes=0;
  function element(){
    nodes++;
    const classes=new Set();
    return {children:[],style:{},dataset:{},writes:0,
      classList:{toggle:(k,v)=>v?classes.add(k):classes.delete(k),contains:k=>classes.has(k)},
      addEventListener(){},setAttribute(k,v){this[k]=v},append(c){this.children.push(c)},
      replaceChildren(...c){this.writes++;this.children=c}};
  }
  for(const [key,value] of Object.entries({document:{createElement:element,body:element()},matchMedia:()=>({matches:true}),addEventListener(){}})){
    const old=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>{if(old) Object.defineProperty(globalThis,key,old); else delete globalThis[key]});
  }
  const bar=element(),el=element();
  let selected,focused,occupied=true,full=false;
  const update=workspaceBar(bar,n=>selected=n);
  let apps=[{id:"foot",name:"Terminal",icon:"foot"}],icons={foot:"a"},pins=["foot"];
  let wins=[{key:1,title:"terminal",appId:"foot"},{key:2,title:"loose",appId:"unknown"}];
  const dock=createDock({el,host:{apps:()=>apps,pinned:()=>pins,windows:()=>wins.map(w=>({...w})),
    t:(_,label)=>label,iconMap:()=>icons,iconUrl:n=>icons[n],iconsRead:()=>true,
    occupied:()=>occupied,fullscreen:()=>full,focus:key=>focused=key}});
  update(1,[1,9],9); dock.refresh();
  assert.match(bar.children.at(-1)["aria-label"],/prepared/);
  const initial=nodes;
  for(let i=0;i<200;i++){
    wins[0].focused=!!(i%2);
    update(1,[9,1],9); dock.refreshWindows();
  }
  assert.equal(nodes,initial);
  assert.deepEqual([bar.writes,el.writes],[1,1]);
  bar.children.at(-1).onclick(); assert.equal(selected,9);
  el.children[1].onclick(); assert.equal(focused,1);
  update(9,[1,9],null);
  assert.equal(bar.children.at(-1).className,"cur occ");
  assert.equal(bar.children.at(-1).title,undefined);
  update(9,[1,10],null);
  assert.equal(bar.children.at(-1).textContent,"0");
  occupied=false; dock.refreshWindows(); assert.equal(dock.opened,true);
  full=true; dock.refreshWindows(); assert.equal(dock.opened,false);
  assert.equal(el.writes,1);
  wins[1].title="renamed"; dock.refreshWindows(); assert.equal(el.children[2].dataset.name,"renamed");
  wins[0].key=3; dock.refreshWindows(); el.children[1].onclick(); assert.equal(focused,3);
  icons={foot:"b"}; dock.refreshWindows(); assert.equal(el.children[1].children[0].src,"b");
  wins=[]; dock.refreshWindows(); assert.equal(el.children.length,2);
  apps=[{...apps[0],name:"New"}]; dock.refreshWindows(); assert.equal(el.children[1].dataset.name,"New");
  pins=[]; dock.refreshWindows(); assert.equal(el.children.length,1);
  const writes=el.writes; dock.refresh(); assert.equal(el.writes,writes+1);
});

test("yield experiment only changes the pinned comparison operands",async()=>{
  const stock=await yieldKernel(20);
  const trial=await yieldKernel(4);
  assert.equal(stock.length,trial.length);
  const changed=[];
  for(let i=0;i<stock.length;i++) if(stock[i]!==trial[i]) changed.push(i);
  for(const start of [117000,174607]) assert.ok(changed.some(i=>i>=start && i<start+4));
  assert.ok(changed.every(i=>[117000,174607].some(start=>i>=start && i<start+4)));
});

test("failed terminal write closes the probe immediately",async()=>{
  const output=new ReadableStream({start(c){c.enqueue(Uint8Array.of(33))}});
  const term=terminalProbe({output,ended:new Promise(()=>{}),async write(){throw Error("write failed")}});
  await term.ready;
  await assert.rejects(term.key(),/write failed/);
  assert.throws(()=>term.key(),/unavailable/);
});
