import {test} from "node:test";
import assert from "node:assert/strict";
import {createTiler} from "../site/fast-wm.mjs";
import {workspaceBar, qtDate} from "../site/fast-extra.mjs";

// Process-local DOM stand-in. The live Chromium fixture checks actual CSS declarations.
let writes=0,frame;
function element(){
  const classes=new Set();
  return {clientWidth:960,clientHeight:640,dataset:{},listeners:{},
    getBoundingClientRect:()=>({left:0,top:0}),
    style:new Proxy({},{set(target,k,v){writes++;target[k]=v;return true}}),
    classList:{add:k=>classes.add(k),remove:k=>classes.delete(k),
      toggle:(k,on)=>on?classes.add(k):classes.delete(k),contains:k=>classes.has(k)},
    addEventListener(name,fn){this.listeners[name]=fn},
    append(){},remove(){},setPointerCapture(){},releasePointerCapture(){}};
}
Object.assign(globalThis,{
  document:{createElement:element,body:element()},addEventListener(){},
  ResizeObserver:class{observe(){} disconnect(){}},
  requestAnimationFrame(fn){frame=fn;return 1},
  cancelAnimationFrame(){frame=null}
});

function wayland(focus=()=>{}){
  return {engine:{setVisible(){},setWindowPosition(){},setTiled(){}},input:{focus,blur(){}}};
}
test("one shell update per action and occupancy does not query live titles",()=>{
  let changes=0, reads=0;
  const t=createTiler({container:element(),onChange(){
    changes++;
    t.windows();
    assert.equal(t.hasWindows(),t.occupied().includes(t.workspace()));
  }});
  t.attach({...wayland(),windows(){reads++;return []}});
  for(const key of [1,2,3])t.mount({key,element:element()});
  t.moveTo(2);
  changes=reads=0;
  for(let i=0;i<20;i++){t.go(1);t.cycle();t.resize(2,0);t.go(2);t.layout()}
  assert.equal(changes,100);
  assert.equal(reads,100);
});
test("workspace buttons retain identity until occupancy or active workspace changes",()=>{
  let writes=0, clicked;
  const bar=workspaceBar({replaceChildren(...nodes){writes++; nodes.at(-1).onclick()}},n=>clicked=n);
  bar(1,[1,7]);bar(1,[7,1]);assert.equal(writes,1);assert.equal(clicked,7);
  bar(7,[1,7]);bar(7,[7]);assert.equal(writes,3);
});

test("repeated input, stable bounds and empty workspace",()=>{
  let focuses=0;
  const t=createTiler({container:element()});
  t.attach(wayland(()=>focuses++));
  t.mount({key:1,element:element()});
  writes=0;
  t.layout(); t.focusKey(1); t.focusKey(1);
  assert.equal(writes,0);
  assert.equal(focuses,3);
  assert.ok(t.hasWindows());
  t.go(2);
  assert.ok(!t.hasWindows());
  assert.ok(!t.frame(1).classList.contains("active"));
  t.goPrevious();
  assert.ok(t.frame(1).classList.contains("active"));
  t.unmount({key:1});
  assert.deepEqual(t.occupied(),[]);
});

test("quick resize commits final motion, cancel drops pending motion, floating bounds remain live",()=>{
  const container=element(),t=createTiler({container});
  t.attach(wayland());
  for(const key of [1,2])t.mount({key,element:element()});
  const send=(type,clientX,altKey=false)=>container.listeners[type]({
    type,clientX,clientY:200,altKey,button:0,preventDefault(){},stopPropagation(){}});
  const left=t.frame(1).style;
  const initial=parseInt(left.width);
  send("pointerdown",480); send("pointermove",490); send("pointermove",500); send("pointerup",500);
  assert.equal(frame,null);
  assert.equal(parseInt(left.width),initial+20);
  send("pointerdown",500); send("pointermove",512); send("pointercancel",512);
  assert.equal(frame,null);
  assert.equal(parseInt(left.width),initial+20);
  t.toggleFloating();
  const right=t.frame(2).style, x=parseInt(right.left);
  send("pointerdown",300,true); send("pointermove",350); frame(); send("pointerup",350);
  assert.equal(parseInt(right.left),x+50);
  const w=parseInt(right.width);
  t.resize(20,0);
  assert.equal(parseInt(right.width),w+20);
});

test("fractional floating resizes match integer configures and skip duplicate sizes",()=>{
  const container=element(),t=createTiler({container}),sent=[];
  let serial=0;
  t.attach({engine:{setVisible(){},setWindowPosition(){},setTiled(conn,surface,edges,w,h){
    sent.push([w,h]);
    const cause=++serial;
    t.onEvent({type:"configure",serial,cause,conn,surface,width:Math.round(w),height:Math.round(h)});
    t.onEvent({type:"acked",serial,conn,surface});
    return cause;
  }},input:{focus(){}}});
  t.mount({conn:1,surface:1,key:"c1s1",element:element()});
  t.toggleFloating();
  sent.length=0;
  const pointer=(type,d)=>container.listeners[type]({type,clientX:300+d,clientY:200+d,
    altKey:true,button:2,preventDefault(){},stopPropagation(){}});
  pointer("pointerdown",0);
  for(const d of [10.5,10.75,20.25]){pointer("pointermove",d);frame()}
  assert.deepEqual(sent,[[583,391],[592,400]]);
  assert.equal(t.frame("c1s1").style.width,"596.25px");
  pointer("pointerup",20.25);
  assert.equal(sent.length,2);
});

test("rapid split drag paces only the slow window and flushes on release",()=>{
  const container=element(), t=createTiler({container});
  const sent=[[],[],[]];
  let serial=0;
  t.attach({engine:{setVisible(){},setWindowPosition(){},setTiled(conn,surface,edges,width,height){
    sent[surface].push(width);
    const cause=++serial;
    t.onEvent({type:"configure",serial,cause,conn,surface,width,height});
    if(surface===1)t.onEvent({type:"acked",serial,conn,surface});
    return cause;
  }},input:{focus(){}}});
  for(const surface of [1,2])t.mount({conn:1,surface,key:"c1s"+surface,element:element()});
  sent[1]=[];sent[2]=[];
  function pointer(type,x){
    container.listeners[type]({type,clientX:x,clientY:100,button:0,preventDefault(){},stopPropagation(){}});
  }
  pointer("pointerdown",480);
  for(const x of [490,500,510]){pointer("pointermove",x);frame()}
  assert.deepEqual(sent[1],[471,481,491]);
  assert.deepEqual(sent[2],[451]);
  assert.equal(t.frame("c1s2").style.width,"435px");
  t.onEvent({type:"acked",serial,conn:1,surface:2});
  assert.deepEqual(sent[2],[451,431]);
  pointer("pointermove",520);frame();
  pointer("pointerup",520);
  assert.deepEqual(sent[2],[451,431,421]);
  t.resize(5,0);
  assert.equal(sent[2].length,4);
});

test("clock respects quoting, 12-hour time, ISO week rollover and day changes",()=>{
  const jan=new Date(2021,0,1,0,5,8), mon=new Date(2021,0,4,13,9,10);
  assert.equal(qtDate(jan,"dddd dd MMMM yyyy 'W'ww hh:mm:ss AP"),"Friday 01 January 2021 W53 12:05:08 AM");
  assert.equal(qtDate(mon,"ddd d MMM M MM yy ww H h:m:s ap"),"Mon 4 Jan 1 01 21 01 13 1:9:10 pm");
  assert.equal(qtDate(mon,"hh 'AP' 'day'"),"13 AP day");
  assert.equal(qtDate(jan,"dddd ww"),"Friday 53");
});
test("unchanged calendar day only formats the requested names once",()=>{
  const d=new Date(2030,9,12);
  let calls=0;
  d.toLocaleDateString=(...args)=>{calls++;return Date.prototype.toLocaleDateString.apply(d,args)};
  qtDate(d,"HH:mm:ss");assert.equal(calls,0);
  for(let i=0;i<30;i++) qtDate(d,"dddd HH:mm");
  assert.equal(calls,1);
});
