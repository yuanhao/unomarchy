import {test} from "node:test";
import assert from "node:assert/strict";
import {gzipSync,gunzipSync} from "node:zlib";
import {randomBytes} from "node:crypto";
import {desktopFilters,enableFilters} from "../site/fast-filters.mjs";

const enabled=(q,keep)=>enableFilters(new URLSearchParams(q),keep);
test("only an explicitly disposable desktop can opt into gzip",()=>{
  assert(enabled("boost=1&keep=0",false));
  assert(!enabled("boost=1&keep=0",true));
  for(const q of ["","boost=1","keep=1&boost=1","keep=0","keep=0&boost=0"])
    assert(!enabled(q,false));
});

function fixture(bytes,args=[],options={}){
  const output=[],errors=[];
  const request={args,isTTY:{stdin:false,stdout:false},signal:new AbortController().signal,
    stdin:new Blob([bytes]).stream(),
    stdout:new WritableStream({write:b=>{output.push(Buffer.from(b));}}),
    stderr:new WritableStream({write:b=>{errors.push(b);}}),...options};
  for(const key of ["env","cwd","pid","uid","gid"])
    Object.defineProperty(request,key,{get:()=>assert.fail("Unexpected metadata read")});
  return {request,output,errors};
}
test("binary input round trips in both directions with standard gzip",async()=>{
  const filter=desktopFilters()["uno-gzip"];
  for(const bytes of [Buffer.alloc(0),randomBytes(1),randomBytes(131073),randomBytes(1048576)]){
    const a=fixture(bytes);
    assert.equal(await filter(a.request),0);
    assert.deepEqual(gunzipSync(Buffer.concat(a.output)),bytes);
    const b=fixture(gzipSync(bytes),["-d"]);
    assert.equal(await filter(b.request),0);
    assert.deepEqual(Buffer.concat(b.output),bytes);
  }
});
test("invalid args, TTYs, truncated data, cancellation and closed pipes fail cleanly",async()=>{
  const filter=desktopFilters()["uno-gzip"];
  const gzip=gzipSync("payload");
  const invalid=Buffer.from(gzip); invalid[invalid.length-8]^=1;
  for(const sample of [fixture(gzip,["--help"]),fixture(gzip,[],{isTTY:{stdout:true}}),
    fixture(gzip.subarray(0,-1),["-d"]),fixture(invalid,["-d"]),fixture(Buffer.alloc(0),["-d"]),
    fixture(gzip,[],{stdout:new WritableStream({write(){throw Error("closed");}})})]){
    assert.notEqual(await filter(sample.request),0);
    assert.equal(sample.errors.length,1);
  }
  assert.equal(await filter(fixture(gzip,[],{signal:AbortSignal.abort()}).request),1);
});
test("two simultaneous streams per VM, capacity released after abort",async()=>{
  const filter=desktopFilters()["uno-gzip"],stop=new AbortController();
  const pending=()=>filter(fixture("",[],{signal:stop.signal,stdin:new ReadableStream()}).request);
  const a=pending(),b=pending();
  const third=fixture("");
  assert.equal(await filter(third.request),1);assert.match(third.errors[0],/busy/);
  assert.equal(await desktopFilters()["uno-gzip"](fixture("").request),0);
  stop.abort();
  assert.deepEqual(await Promise.all([a,b]),[1,1]);
  assert.equal(await filter(fixture("").request),0);
});

test("oversized input and expanded output fail before exceeding their byte limits",async()=>{
  const filter=desktopFilters()["uno-gzip"];
  const limit=32*1024*1024;
  const bytes=Buffer.alloc(limit+1);
  for(const [input,args] of [[bytes,[]],[gzipSync(bytes),["-d"]]]){
    let written=0;
    const stdout=new WritableStream({write(chunk){written+=chunk.byteLength;}});
    const sample=fixture(input,args,{stdout});
    assert.equal(await filter(sample.request),1);
    assert.match(sample.errors.join(""),/size limit exceeded/);
    assert(written<=limit);
  }
});
