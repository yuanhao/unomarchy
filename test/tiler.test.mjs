import {test} from "node:test";
import assert from "node:assert/strict";
import {createTiler} from "../site/fast-wm.mjs";
import {exercise} from "../tools/tiler-workload.mjs";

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
  ResizeObserver:class{observe(){}},
  requestAnimationFrame(fn){frame=fn;return 1},
  cancelAnimationFrame(){frame=null}
});

test("one shell update per action and one live list read per update",()=>{
  const {changes,reads}=exercise(createTiler,20);
  assert.equal(changes,100);
  assert.equal(reads,100);
});

test("host before Wayland, repeated input, stable bounds and empty workspace",()=>{
  let focuses=0;
  const t=createTiler({container:element()});
  t.mount({key:1,host:{focus(){focuses++}},element:element()});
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
  for(const key of [1,2])t.mount({key,host:{focus(){}},element:element()});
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
