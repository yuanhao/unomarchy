import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../site/sw.js", import.meta.url), "utf8");
const large = 262144, small = 65536;
const image = "os.erofs";
const bytes = Buffer.alloc(small * 66 + 1337);
for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(i / small) + i % 23;

function encoded(chunk, order) {
  const offset = 16 + order.length * 4;
  const pack = Buffer.alloc(offset + chunk * order.length);
  pack.write("UNOPACK1");
  pack.writeUInt32LE(chunk, 8);
  pack.writeUInt32LE(order.length, 12);
  for (const [i, id] of order.entries()) {
    pack.writeUInt32LE(id, 16 + i * 4);
    bytes.copy(pack, offset + i * chunk, id * chunk, (id + 1) * chunk);
  }
  return pack;
}

function worker(file, stores = new Map()) {
  const fetched = [], matched = [];
  const cache = {
    async match(key) { matched.push(key); return stores.get(key)?.clone(); },
    async put(key, value) { stores.set(key, value); }
  };
  async function fetch(url, opts) {
    if (opts?.method === "HEAD") return new Response(null, { headers: { "content-length": bytes.length } });
    fetched.push(url);
    if (opts?.headers?.range) {
      const [a, b] = opts.headers.range.slice(6).split("-").map(Number);
      return new Response(bytes.subarray(a, b + 1), { status: 206, headers: { "content-range": "bytes " + a + "-" + b + "/" + bytes.length } });
    }
    return new Response(file);
  }
  const scope = { self: { addEventListener() {} }, Blob, TextDecoder, Response, fetch, caches: { open: async () => cache } };
  const { pack, serve } = runInNewContext(source + "\n;({pack,serve})",scope);
  const read = async (a, b, solo = false) => {
    const response = await serve({ url: "/" + image }, image, a, b, !solo, solo);
    assert.equal(response.status, 206);
    assert.equal(response.headers.get("content-range"), "bytes " + a + "-" + Math.min(bytes.length - 1,b) + "/" + bytes.length);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes.subarray(a, b + 1));
  };
  return { pack, read, fetched, matched, stores };
}

test("compact requests combine adjacent disk reads across cache segments and trim the image tail", async () => {
  const order = Array.from({length: 67}, (_, i) => i);
  const w = worker(encoded(small, order));
  const p = w.pack(image, true, "compact");
  await p.ready;
  assert.equal(p.state, "stored");
  await Promise.all([w.read(7, bytes.length + 8192), w.read(3, 10 * small - 1), w.read(3 * small, 6 * small)]);
  assert.deepEqual(w.fetched, ["/os.compact.pack"]);
  assert.equal(w.matched.filter(k => k.includes("/seg/")).length, 2);
});

test("reordered standalone chunks use their own loose cache and reuse the large browser cache", async () => {
  const w = worker(encoded(small, [4, 0, 3]));
  const p = w.pack(image, false, "solo");
  await p.ready;
  w.stores.set("/__chunk/os.erofs/1", new Response(bytes.subarray(large, 2 * large)));
  await w.read(14, 8 * small - 1, true);
  assert.deepEqual(w.fetched, ["/os.solo.pack", "/os.erofs"]);
  assert.equal(p.fromNetwork, 2);
  assert.equal(p.fromCache, 3);
  assert(w.stores.has("/__small/os.erofs/1"));
  assert.equal((await w.stores.get("/__chunk/os.erofs/1").clone().arrayBuffer()).byteLength, large);
  await w.read(0, 8 * small - 1, true);
  assert.equal(w.fetched.length, 2);
});

test("old and compact pack caches remain usable after opt-in and rollback", async () => {
  for (const [kind, size] of [["fast", large], ["compact", small]]) {
    const first = worker(encoded(size, [0,1,2,3]));
    await first.pack(image, true, kind).ready;
    const second = worker(null, first.stores);
    await second.pack(image, true, kind === "compact" ? "fast" : "compact").ready;
    await second.read(0, 4 * small - 1);
    await second.read(0, 4 * small - 1, true);
    assert.equal(second.fetched.length, 0);
  }
});

test("wrong chunk sizes fail back to image ranges without publishing a misleading cache index", async () => {
  const w = worker(encoded(large, [0]));
  const p = w.pack(image, true, "compact");
  await p.ready;
  assert.equal(p.state, "failed");
  assert.equal(w.stores.size, 0);
});

test("standalone URLs negotiate pack support with the controlling worker", async () => {
  const helper = readFileSync(new URL("../site/boot-pack.mjs", import.meta.url), "utf8");
  const location = new URL("https://example.test/app/vim");
  const choose = async (enabled, serviceWorker) => {
    const scope = { location, URL, MessageChannel, setTimeout, clearTimeout,
      window: { UNOMARCHY_SOLO_PACK: enabled }, navigator: { serviceWorker } };
    const distro = await runInNewContext(helper.replace("export ", "") + "\nsoloDistro('os.erofs')", scope);
    assert.equal(distro.kind, "http");
    return [distro.url.slice(location.origin.length), distro.chunkSize];
  };
  const supported = {
    async register(name) { assert.equal(name, "/sw.js"); return {}; },
    controller: { postMessage(data, [port]) { assert.equal(data.type, "supportsSolo"); port.postMessage("solo"); port.close(); } }
  };
  assert.deepEqual(await choose(false, undefined), ["/os.erofs?solo=1", large]);
  assert.deepEqual(await choose(true, undefined), ["/os.erofs?solo=1", small]);
  assert.deepEqual(await choose(false, supported), ["/os.erofs?solo=1", large]);
  assert.deepEqual(await choose(true, supported), ["/os.erofs?solo=1&pack=solo", small]);
  const stale = { controller: {}, async register() { throw Error("offline"); } };
  assert.deepEqual(await choose(true, stale), ["/os.erofs?solo=1&pack=fast", small]);
});
