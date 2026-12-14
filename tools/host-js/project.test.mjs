import test from "node:test";
import assert from "node:assert/strict";
import {createProject} from "./project-task.mjs";

test("separate projects isolate files and reject stale edits and lookups",()=>{
  const a=createProject(),b=createProject();
  const load=body=>({op:"load",entries:[["src",body]],version:0});
  assert.equal(a(load("alpha alpha\nalpha\n")),1);
  assert.equal(b(load("beta")),1);
  const find={op:"find",version:0,term:"alpha"};
  assert.deepEqual(a(find),[["src",1],["src",2]]);
  assert.deepEqual(b(find),[]);
  assert.equal(a(load("again")),null);
  const edit={op:"edit",path:"src",body:"beta",version:1};
  assert.equal(a({...edit,version:2}),null);
  assert.equal(a(edit),1);
  assert.equal(a(edit),null);
  assert.equal(a(find),null);
  assert.deepEqual(a({...find,version:1}),[]);
  assert.deepEqual(b({...find,term:"beta"}),[["src",1]]);
});
test("indexed counts preserve ordering, limit and invalidation",()=>{
  const dispatch=createProject();
  dispatch({op:"load",entries:[["a","word word work wo wo \n world"],["b","work"]],version:0});
  function check(version,expected){
    for(const op of ["indexed","tokens"])assert.deepEqual(dispatch({op,term:"wo",version}),expected);
  }
  check(0,[["wo",2],["word",2],["work",2],["world",1]]);
  dispatch({op:"edit",version:1,path:"a",body:"wonder"});
  check(1,[["wonder",1],["work",1]]);
  dispatch({op:"edit",version:2,path:"a",body:Array.from({length:50},(_,i)=>"word"+i).join(" ")});
  check(2,Array.from({length:10},(_,i)=>["word"+[0,1,10,11,12,13,14,15,16,17][i],1]));
  for(const op of ["eval","script","constructor","__proto__"])
    assert.equal(dispatch({op,version:2,term:"wo"}),null);
});
