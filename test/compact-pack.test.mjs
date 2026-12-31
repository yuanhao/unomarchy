import { test } from "node:test";
import { bootWorker } from "../site/boot-pack.mjs";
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
  const fetched = [], matched = [], passthrough = [], overrides = {}, handlers = {};
  const location = new URL("https://example.test/");
  const cache = {
    async match(key) { matched.push(key); return stores.get(key)?.clone(); },
    async put(key, value) { stores.set(key, value); }
  };
  async function fetch(url, opts) {
    if (opts?.method === "HEAD") return overrides.head || new Response(null, { headers: { "content-length": bytes.length } });
    const original = url instanceof Request;
    if (original) passthrough.push(url.headers.get("range"));
    else fetched.push(new URL(url, location).pathname);
    const range = original ? url.headers.get("range") : opts?.headers?.range;
    if (range) {
      if (!original && overrides.range) return overrides.range;
      const [a, b] = range.slice(6).split("-").map(Number);
      if (a >= bytes.length || b < a) return new Response(null, { status: 416 });
      const end = Math.min(b, bytes.length - 1);
      return new Response(bytes.subarray(a, end + 1), { status: 206, headers: { "content-range": "bytes " + a + "-" + end + "/" + bytes.length } });
    }
    return new Response(file);
  }
  const scope = { self: { addEventListener(type, fn) { handlers[type] = fn; } }, location, URL,
    Blob, TextDecoder, Response, fetch, caches: { open: async () => cache } };
  const pack = runInNewContext(source + "\n;pack",scope);
  const request = (a, b, solo = false) => {
    const url = new URL(image + (solo ? "?solo=1&pack=solo" : "?pack=fast"), location);
    let response;
    handlers.fetch({ request: new Request(url, { headers: { range: "bytes=" + a + "-" + b } }),
      respondWith(promise) { response = promise; } });
    return response;
  };
  const read = async (a, b, solo = false) => {
    const response = await request(a, b, solo);
    assert.equal(response.status, 206);
    assert.equal(response.headers.get("content-range"), "bytes " + a + "-" + Math.min(bytes.length - 1,b) + "/" + bytes.length);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes.subarray(a, b + 1));
  };
  return { pack, read, request, fetched, matched, stores, passthrough, overrides };
}

test("a failed or missing image length passes the original range through and recovers", async () => {
  const w = worker(encoded(small, [0]));
  const p = w.pack(image, true, "compact");
  await p.ready;
  for (const head of [new Response(null, { status: 503 }),
    new Response(null, { status: 502, headers: { "content-length": "16" } }),
    new Response(null), new Response(null, { headers: { "content-length": "0" } })]) {
    w.overrides.head = head;
    await w.read(3, 100);
    assert.equal(p.size, undefined);
  }
  delete w.overrides.head;
  await w.read(3, 100);
  assert.equal(p.size, bytes.length);
  assert.deepEqual(w.passthrough, Array(4).fill("bytes=3-100"));
});

test("unsatisfiable reads never return padding or an empty 206", async () => {
  const w = worker(encoded(small, [66]));
  await w.pack(image, true, "compact").ready;
  assert.equal((await w.request(bytes.length, bytes.length + 5)).status, 416);
  assert.equal((await w.request(9, 8)).status, 416);
  await w.read(bytes.length - 30, bytes.length + 5);
  assert.equal(w.passthrough.length, 2);
});

test("wrong and truncated network ranges never enter the loose cache", async () => {
  const w = worker(encoded(small, [1]));
  const p = w.pack(image, true, "compact");
  await p.ready;
  for (const [data, range] of [
    [bytes.subarray(0, small), "bytes 1-" + small + "/" + bytes.length],
    [bytes.subarray(0, 17), "bytes 0-" + (small - 1) + "/" + bytes.length],
    [bytes.subarray(0, small), "invalid"]
  ]) {
    w.overrides.range = new Response(data, { status: 206, headers: { "content-range": range } });
    await w.read(0, small + 20);
    assert(!w.stores.has("/__small/os.erofs/0"));
    assert.equal(p.size, undefined);
  }
  delete w.overrides.range;
  await w.read(0, small + 20);
  assert(w.stores.has("/__small/os.erofs/0"));
  assert.equal(w.passthrough.length, 3);
});

test("a short cached segment or loose chunk is refetched without shifting following bytes", async () => {
  const w = worker(encoded(small, [0, 1, 2]));
  const p = w.pack(image, true, "compact");
  await p.ready;
  w.stores.set(p.base + "/seg/0", new Response(bytes.subarray(0, small)));
  w.stores.set("/__small/os.erofs/1", new Response(bytes.subarray(small, small + 7)));
  w.stores.set("/__chunk/os.erofs/0", new Response(bytes.subarray(0, 17)));
  await w.read(10, 2 * small + 42);
  await w.read(10, 2 * small + 42);
  assert.deepEqual(w.fetched, ["/os.compact.pack", "/os.erofs"]);
  assert.deepEqual(w.passthrough, []);
});

test("a short final range is cached only up to the end of the image", async () => {
  const w = worker(encoded(small, [0]));
  await w.pack(image, true, "compact").ready;
  await w.read(bytes.length - 200, bytes.length + small);
  await w.read(bytes.length - 200, bytes.length + small);
  assert.equal((await w.stores.get("/__small/os.erofs/66").clone().blob()).size, 1337);
  assert(!w.stores.has("/__small/os.erofs/67"));
  assert.deepEqual(w.fetched, ["/os.compact.pack", "/os.erofs"]);
  assert.deepEqual(w.passthrough, []);
});

test("compact requests combine adjacent disk reads across cache segments and trim the image tail", async () => {
  const order = Array.from({length: 67}, (_, i) => i);
  const w = worker(encoded(small, order));
  const p = w.pack(image, true, "compact");
  await p.ready;
  assert.equal(p.state, "stored");
  await Promise.all([w.read(7, bytes.length + 8192), w.read(3, 10 * small - 1), w.read(3 * small, 6 * small)]);
  assert.deepEqual(w.fetched, ["/os.compact.pack"]);
  assert.deepEqual(w.passthrough, []);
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
  assert.deepEqual(w.passthrough, []);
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
    assert.deepEqual(second.passthrough, []);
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
    const distro = await runInNewContext(helper.replaceAll("export ", "") + "\nsoloDistro('os.erofs')", scope);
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

test("boot continues if registration or activation stalls, and uses an activated controller", async () => {
  for (const register of [() => new Promise(() => {}), async () => ({ installing: {} })]) {
    const sw = Object.assign(new EventTarget(), { register, controller: null });
    assert.equal(await bootWorker(sw, 20), null);
  }
  const sw = Object.assign(new EventTarget(), { register: async () => ({}), controller: null });
  const activation = bootWorker(sw);
  sw.controller = {};
  sw.dispatchEvent(new Event("controllerchange"));
  assert.equal(await activation, sw.controller);
});
