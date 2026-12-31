import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../site/sw.js", import.meta.url), "utf8");
const chunk = 262144;

function stream(count, refuseWrites = false) {
  let writer;
  const body = new ReadableStream({ start(c) { writer = c; } });
  const entries = new Map(), cache = {
    match: async key => entries.get(key)?.clone(),
    async put(key, value) {
      if (refuseWrites) throw Error("full");
      entries.set(key, value);
    }
  };
  const ctx = { self: { addEventListener() {} }, Blob, TextDecoder, Response,
    caches: { open: async () => cache }, fetch: async () => new Response(body) };
  const { pack, fromPack, serve } = runInNewContext(source + "\n;({pack,fromPack,serve})",ctx);
  const state = pack("test.erofs", true);
  const head = Buffer.alloc(16 + count * 4);
  head.write("UNOPACK1");
  head.writeUInt32LE(chunk,8);
  head.writeUInt32LE(count,12);
  for (let i=0; i<count; i++) head.writeUInt32LE(i,16+i*4);
  writer.enqueue(head.subarray(0,7));
  writer.enqueue(head.subarray(7));
  return { state, writer, read: i => fromPack(state,i), entries, cache,
    firstRange: () => serve({ url: "/test.erofs" }, "test.erofs", 0, chunk - 1, true, false) };
}

test("an arriving pack serves every complete chunk before its segment is stored", async () => {
  const { state, writer, read } = stream(18);
  writer.enqueue(Buffer.alloc(chunk-1,17));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(state.arrived,0);
  const first = read(0);
  writer.enqueue(Buffer.from([33,42]));
  const data = await (await first).arrayBuffer();
  assert.equal(data.byteLength,chunk);
  assert.equal(new Uint8Array(data).at(-1),33);
  assert.equal(state.segs.size,0);
  writer.enqueue(Buffer.alloc(16*chunk-1,88));
  assert.equal(new Uint8Array(await (await read(16)).arrayBuffer())[0],88);
  writer.enqueue(Buffer.alloc(chunk,99));
  writer.close();
  await state.ready;
  assert.equal(state.state,"stored");
  assert.equal(new Uint8Array(await (await read(1)).arrayBuffer())[0],42);
  assert.equal(new Uint8Array(await (await read(17)).arrayBuffer()).at(-1),99);
});

test("incomplete streams never publish an index or claim missing data", async () => {
  const { state, writer, read, entries } = stream(2);
  writer.enqueue(Buffer.alloc(chunk + 10,5));
  writer.close();
  await state.ready;
  assert.equal(state.state,"failed");
  assert.equal(entries.size,0);
  assert.equal((await read(0)).size,chunk);
  assert.equal(await read(1),null);
});

test("a full cache leaves a readable in-memory segment", async () => {
  const { state, writer, read } = stream(1,true);
  writer.enqueue(Buffer.alloc(chunk,7));
  writer.close();
  await state.ready;
  assert.equal(state.state,"memory");
  assert.equal((await read(0)).size,chunk);
});

test("streaming bounds retained segments and shares concurrent readbacks before the index is published", async () => {
  const { state, writer, read, cache } = stream(6 * 16);
  const writing = Promise.withResolvers(), resume = Promise.withResolvers();
  const { put, match } = cache;
  cache.put = async (key, response) => {
    if (key.endsWith("/seg/5")) { writing.resolve(); await resume.promise; }
    return put(key, response);
  };
  let matches = 0;
  cache.match = key => { if (key.includes("/seg/")) matches++; return match(key); };
  for (let i = 0; i < 6; i++) writer.enqueue(Buffer.alloc(16 * chunk, 20 + i));
  writer.close();
  await writing.promise;
  assert.equal(state.segs.size, 4);
  assert.equal(state.segs.has(0), false);
  const data = await Promise.all([read(0), read(1)]);
  assert.equal(matches, 1);
  for (const blob of data) assert.equal(new Uint8Array(await blob.arrayBuffer())[0], 20);
  assert.equal(state.segs.size, 4);
  assert.equal(new Uint8Array(await (await read(95)).arrayBuffer())[0], 25);
  resume.resolve();
  await state.ready;
  assert.equal(state.state, "stored");
});

test("quota failure bounds retained data and falls back without reading stale unindexed segments", async () => {
  const { state, writer, read, entries, firstRange } = stream(5 * 16, true);
  entries.set("/__pack/test.erofs~fast/seg/0", new Response(Buffer.alloc(chunk, 99)));
  for (let i = 0; i < 5; i++) writer.enqueue(Buffer.alloc(16 * chunk, 11 + i));
  writer.close();
  await state.ready;
  assert.equal(state.state, "memory");
  assert.equal(state.segs.size, 4);
  assert.equal(await read(0), null);
  assert.equal(new Uint8Array(await (await read(79)).arrayBuffer())[0], 15);
  state.size = 80 * chunk;
  entries.set("/__chunk/test.erofs/0", new Response(Buffer.alloc(chunk, 11)));
  assert.equal(new Uint8Array(await (await firstRange()).arrayBuffer())[0], 11);
  assert.equal(state.fromCache, 1);
});

test("standalone apps do not start a desktop pack in a controlled tab", () => {
  const handlers = {}, location = new URL("https://example.test/");
  const self = { addEventListener(type, fn) { handlers[type] = fn; } };
  runInNewContext(source, { self, location, URL });
  const request = new Request(new URL("arch.erofs?solo=1", location), { headers: { range: "bytes=0-262143" } });
  handlers.fetch({ request, respondWith() { assert.fail("standalone image range was intercepted"); } });
});
