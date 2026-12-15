import { test } from "node:test";
import assert from "node:assert/strict";
import { brotliCompressSync, brotliDecompressSync } from "node:zlib";
import { createHash } from "node:crypto";
import worker from "../deploy/worker.mjs";

const raw = Buffer.from("UNOPACK1".repeat(512)), br = brotliCompressSync(raw);
const digest = data => createHash("sha256").update(data).digest("hex");
async function request(name, {method="GET", enabled=true, have=true, encoding="gzip, br", original, range}={}) {
  const objects = new Map([[name,raw]]);
  if (have) objects.set(name+"."+digest(raw)+".br",br);
  const env = { BROTLI_PACKS: enabled ? "1" : "0", IMAGES: {
    async get(path,opts) {
      const [key, file] = path.split("/");
      const data = objects.get(key);
      if (!data) return null;
      const part = 512;
      if (file==="manifest.json") return { json: async () => ({size:data.length,part,sha256:digest(data)}) };
      const offset=Number(file.slice(5))*part+opts.range.offset;
      return {body:new Blob([data.subarray(offset,offset+opts.range.length)]).stream()};
    }
  }};
  const headers = {"accept-encoding":encoding};
  if (range) headers.range=range;
  const req = new Request("https://test.invalid/"+name,{method,headers});
  if (original !== undefined) req.cf={clientAcceptEncoding:original};
  return worker.fetch(req,env,{waitUntil(){}});
}
test("a whole boot pack can use the sidecar with an independent validator", async () => {
  const res=await request("one.fast.pack");
  assert.equal(res.headers.get("vary"),"Accept-Encoding");
  assert.equal(res.headers.get("content-encoding"),"br");
  assert.equal(res.headers.get("etag"),'"'+digest(br).slice(0,32)+'"');
  assert.deepEqual(brotliDecompressSync(await res.arrayBuffer()),raw);
  const head=await request("one.fast.pack",{method:"HEAD"});
  assert.equal(head.body,null);
  assert.equal(+head.headers.get("content-length"),br.length);
});
test("unsupported, missing, disabled and image requests use the original bytes", async () => {
  for (const [file,opts] of [["a.pack",{original:"gzip"}],["b.pack",{encoding:"br;q=0"}],
    ["c.pack",{have:false}],["d.pack",{enabled:false}],["app.erofs",{}]]) {
    const res=await request(file,opts);
    assert.equal(res.headers.get("content-encoding"),null);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()),raw);
  }
});
test("ranges still address the identity representation across part boundaries", async t => {
  const previous = globalThis.caches;
  t.after(() => { if (previous) globalThis.caches = previous; else delete globalThis.caches; });
  globalThis.caches = {default:{match:async()=>null,put:async()=>{}}};
  const res=await request("range.pack",{range:"bytes=509-528"});
  assert.equal(res.status,206);
  assert.equal(res.headers.get("content-encoding"),null);
  assert.deepEqual(Buffer.from(await res.arrayBuffer()),raw.subarray(509,529));
});
