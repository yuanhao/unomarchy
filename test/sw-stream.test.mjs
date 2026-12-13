// Run from the repository root with Node 24. No network, server or browser required.
// Optional: PACK_PREFIX=arch-next node test/sw-stream.test.mjs uses local image bytes.
import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
const C=262144, prefix=process.env.PACK_PREFIX;
function fixture(suffix,n) {
  if(prefix) return readFileSync(prefix+suffix);
  const a=Buffer.alloc(16+4*n+n*C);
  a.write('UNOPACK1'); a.writeUInt32LE(C,8); a.writeUInt32LE(n,12);
  for(let i=0;i<n;i++) {
    a.writeUInt32LE(i+34,16+4*i);
    a.fill(i+1,16+4*n+i*C,16+4*n+(i+1)*C);
  }
  return a;
}
const worker=readFileSync(process.env.WORKER || 'site/sw.js','utf8');
const sha=a=>createHash('sha256').update(Buffer.from(a)).digest('hex');
const cache=new Map(), get=async k=>cache.has(k)?new Response(cache.get(k)):undefined;
let ranges=0, downloads=0, src, extra;
const fakeFetch=async (url,opt)=>{
  if(url.endsWith('.fast.pack'))return new Response(new ReadableStream({start(c){src=c}}));
  if(url.endsWith('.more.pack')){
    downloads++;
    let at=0;
    return new Response(new ReadableStream({pull(c){
      if(at>=extra.length)return c.close();
      let end=Math.min(extra.length,at+(at===0?8:65536));
      c.enqueue(extra.subarray(at,end));at=end;
    }}));
  }
  if(opt.method==='HEAD')return new Response(null,{headers:{'content-length':'1209581568'}});
  ranges++;
  const start=Number(opt.headers.range.match(/\d+/)[0]);
  return new Response(bytes(start/C),{status:206,headers:{'content-range':'bytes '+start+'-'+(start+C-1)+'/1209581568'}});
};
const api=runInNewContext(worker+'\n;({pack,serve,more})',{
  self:{addEventListener(){}},caches:{open:async()=>({match:get,put:async(k,v)=>cache.set(k,await v.arrayBuffer())})},
  fetch:fakeFetch,setTimeout,clearTimeout,Response,Blob,TextDecoder,console
});
const fast=fixture('.fast.pack',18), count=fast.readUInt32LE(12), off=16+4*count;
const idx=i=>fast.readUInt32LE(16+4*i);
function bytes(chunk){
  for(let i=0;i<count;i++)if(idx(i)===chunk)return fast.subarray(off+i*C,off+(i+1)*C);
  throw Error('unexpected range');
}
const name='demo.erofs',p=api.pack(name,true);
const tick=()=>new Promise(r=>setImmediate(r));
async function read(i) {
  let a=idx(i)*C;
  const r=await api.serve({url:name},name,a+31,a+C-13,true);
  assert.deepEqual(Buffer.from(await r.arrayBuffer()),bytes(idx(i)).subarray(31,C-12));
}
await tick();
for(let i=0;i<16;i++){
  src.enqueue(fast.subarray(i===0?0:off+i*C,off+(i+1)*C));
  await tick(); await read(i);
}
console.log('First 16 reads: range fallbacks',ranges,'pack hits',p.fromPack);
src.enqueue(fast.subarray(off+16*C));src.close();await p.ready;
assert.equal(p.state,'stored'); await read(count-1);
cache.clear();
const fastDelta = prefix && existsSync(prefix+'.fast.more.pack');
extra=fixture(fastDelta?'.fast.more.pack':'.more.pack',21);
if (fastDelta) {
  const bootIds=new Set(Array.from({length:count},(_,i)=>idx(i)));
  const deltaCount=extra.readUInt32LE(12);
  assert.equal(extra.length,16+(4+C)*deltaCount);
  for(let i=0;i<deltaCount;i++){
    const id=extra.readUInt32LE(16+4*i);
    assert(!bootIds.has(id),'duplicate boot or browser chunk '+id);
    bootIds.add(id);
  }
}
const n=extra.readUInt32LE(12);
const start=performance.now();
await Promise.all([api.more(name),api.more(name)]);
console.log('Two concurrent browser requests: streams',downloads,'chunks per stream',n,'ms',Math.round(performance.now()-start));
for(let i=0;i<n;i++){
  const id=extra.readUInt32LE(16+i*4),a=16+4*n+i*C;
  assert.equal(sha(cache.get('/__chunk/'+name+'/'+id)),sha(extra.subarray(a,a+C)));
}
const done='/__more/'+name+'/done';
assert(cache.has(done));
const first=downloads;await api.more(name);assert.equal(downloads,first);
const whole=extra;cache.clear();extra=extra.subarray(0,16+4*n+C+9);await api.more(name);
assert(!cache.has(done));
extra=whole;await api.more(name);assert(cache.has(done));
console.log('Hash checks OK, final boot segment OK, truncated browser stream left incomplete');
assert.deepEqual([ranges,first],[0,1]);
// A fast pack may be absent on legacy deployments. The already stored legacy delta must be reused.
const originalFetch=fakeFetch;
let fastAttempts=0;
const fallback=runInNewContext(worker+'\n;({more,nearby,arrivingBrowser})',{
  self:{addEventListener(){}},caches:{open:async()=>({match:get,put:async(k,v)=>cache.set(k,await v.arrayBuffer())})},
  fetch:(url,opts)=>{
    if(url.endsWith(".fast.more.pack")){fastAttempts++;return new Response(null,{status:404});}
    return originalFetch(url,opts);
  },setTimeout,clearTimeout,Response,Blob,TextDecoder,console
});
const previous=downloads;
await fallback.more(name,true);
assert.equal(fastAttempts,1);assert.equal(downloads,previous);
const queue={ids:new Uint32Array([1,2,3,4,5]),at:0,waiters:new Set()};
fallback.arrivingBrowser.set(name,queue);
assert.equal(await fallback.nearby(name,5),null);
const incoming=fallback.nearby(name,2);
assert.equal(queue.waiters.size,1);
for(const finish of queue.waiters)finish(new Blob(['ready']));
assert.equal(await (await incoming).text(),'ready');
assert.equal(await fallback.nearby(name,3),null);
assert.equal(queue.waiters.size,0);
// Cache failures must drain pending writes, drop the lock and leave the marker absent.
let inflight=0,max=0;
const limited=runInNewContext(worker+'\n;({more,browserDownloads})',{
  self:{addEventListener(){}},caches:{open:async()=>({match:async()=>null,put:async(k)=>{
    assert(!k.endsWith('/done'));inflight++;max=Math.max(max,inflight);
    await tick();inflight--;throw Error("quota");
  }})},fetch:fakeFetch,setTimeout,clearTimeout,Response,Blob,TextDecoder,console
});
await limited.more(name);
assert.equal(inflight,0);assert(max>0&&max<=4);
assert.equal(limited.browserDownloads.size,0);
