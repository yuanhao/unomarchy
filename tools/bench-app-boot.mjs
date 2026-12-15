// Cold boot of one trusted, local ARM64 image. No persistent disk or guest network.
// node tools/bench-app-boot.mjs ./app.erofs 'command' 'expected output'
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { brotliCompressSync, constants } from "node:zlib";
import { launchBrowser } from "../test/browser.mjs";

const [file, command, expected] = process.argv.slice(2);
assert(file && command && expected, "Supply the image path, guest shell command and expected output");
const image = readFileSync(file),
  chunk = 262144;
const mbps = +(process.env.MBPS || 25),
  delay = +(process.env.DELAY || 40);
const workers = { stream: readFileSync(new URL("../site/sw.js", import.meta.url)) };
workers.brpack = workers.stream;
if (process.env.OLD_SW) workers.old = readFileSync(process.env.OLD_SW);
const assets = new Map(),
  order = new Set();
const compress = (data) => brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } });
let stats, mode, available, packed, encodedPack;
const server = createServer(async (req, res) => {
  const name = new URL(req.url, "http://localhost").pathname;
  const trial = stats;
  if (req.headers.host !== "127.0.0.1:" + server.address().port || !["GET", "HEAD"].includes(req.method))
    return res.writeHead(403).end();
  const headers = {
    "cross-origin-opener-policy": "same-origin",
    "cross-origin-embedder-policy": "require-corp",
    "cross-origin-resource-policy": "same-origin",
    "cache-control": "no-store",
    "content-type": "application/octet-stream",
  };
  let data,
    status = 200;
  if (name === "/") {
    headers["content-type"] = "text/html";
    data = Buffer.from("<!doctype html><title>Cold boot</title>");
  } else if (name === "/sw.js") {
    headers["content-type"] = "text/javascript";
    data = workers[mode] || workers.stream;
  } else if (name === "/app.pack") {
    data = packed;
    if (mode === "brpack") {
      headers["content-encoding"] = "br";
      data = encodedPack;
    }
  } else if (name === "/app.erofs") {
    headers["accept-ranges"] = "bytes";
    data = image;
    const r = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
    if (r) {
      const start = +r[1],
        end = r[2] ? Math.min(+r[2], image.length - 1) : image.length - 1;
      if (start > end) return res.writeHead(416).end();
      status = 206;
      headers["content-range"] = "bytes " + start + "-" + end + "/" + image.length;
      data = image.subarray(start, end + 1);
      if (mode === "trace")
        for (let i = Math.floor(start / chunk); i <= Math.floor(end / chunk); i++) order.add(i);
      if (req.method === "GET") trial.ranges++;
    }
  } else if (/^\/(?:_chunks\/)?[\w-]+\.(mjs|wasm)$/.test(name)) {
    headers["content-type"] = name.endsWith(".wasm") ? "application/wasm" : "text/javascript";
    if (!assets.has(name)) {
      let raw;
      try {
        raw = readFileSync(new URL("../node_modules/unkernel/dist" + name, import.meta.url));
      } catch {
        return res.writeHead(404).end();
      }
      assets.set(name, { raw, br: compress(raw) });
    }
    const encoded = mode !== "raw" && /\bbr\b/.test(req.headers["accept-encoding"] || "");
    if (encoded) headers["content-encoding"] = "br";
    data = assets.get(name)[encoded ? "br" : "raw"];
  }
  if (!data) return res.writeHead(404).end();
  if (mode !== "trace") await sleep(delay);
  res.writeHead(status, { ...headers, "content-length": data.length });
  if (req.method === "HEAD") return res.end();
  for (let i = 0; i < data.length && !res.destroyed; i += 65536) {
    const part = data.subarray(i, i + 65536);
    if (mode !== "trace" && mbps > 0) {
      available = Math.max(available, performance.now()) + (part.length * 8) / (mbps * 1000);
      await sleep(Math.max(0, available - performance.now()));
    }
    if (res.destroyed) return;
    trial.bytes += part.length;
    if (name === "/app.erofs") trial.direct += part.length;
    if (name === "/app.pack") trial.pack += part.length;
    res.write(part);
  }
  res.end();
});
const browser = await launchBrowser();
try {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const run = async (variant) => {
    mode = variant;
    stats = { bytes: 0, direct: 0, pack: 0, ranges: 0 };
    available = 0;
    const page = await browser.newPage();
    try {
      await page.goto("http://127.0.0.1:" + server.address().port);
      const result = await page.evaluate(
        async ({ pack, command, chunk }) => {
          if (pack) {
            await navigator.serviceWorker.register("/sw.js");
            await navigator.serviceWorker.ready;
            if (!navigator.serviceWorker.controller)
              await new Promise((r) =>
                navigator.serviceWorker.addEventListener("controllerchange", r, { once: true }),
              );
            navigator.serviceWorker.controller.postMessage({ type: "image", image: "app.erofs" });
          }
          const { createKernel } = await import("/web.mjs");
          const vm = await createKernel({
            distro: { kind: "http", url: location.origin + "/app.erofs", chunkSize: chunk },
            worker: true,
            shm: true,
            memoryMiB: 512,
          });
          const boot = Math.round(performance.now());
          const r = await vm.exec("/bin/sh", ["-ec", command], { signal: AbortSignal.timeout(30000) });
          return { boot, done: Math.round(performance.now()), code: r.exitCode, out: r.stdout };
        },
        { pack: variant in workers, command, chunk },
      );
      assert.equal(result.code, 0);
      assert(result.out.includes(expected), "Guest output mismatch");
      console.log(JSON.stringify({ variant, mbps, delay, boot: result.boot, done: result.done, ...stats }));
    } finally {
      await page.context().close();
    }
  };
  await run("trace");
  assert(order.size > 0);
  const start = 16 + order.size * 4;
  packed = Buffer.alloc(start + order.size * chunk);
  packed.write("UNOPACK1");
  packed.writeUInt32LE(chunk, 8);
  packed.writeUInt32LE(order.size, 12);
  [...order].forEach((c, i) => {
    packed.writeUInt32LE(c, 16 + 4 * i);
    image.copy(packed, start + i * chunk, c * chunk, (c + 1) * chunk);
  });
  encodedPack = compress(packed);
  const sequence = process.env.PACK_ONLY ? Object.keys(workers) : ["raw", "ranges", ...Object.keys(workers)];
  for (let i = 0; i < Number(process.env.RUNS || 2); i++) {
    for (const variant of sequence) await run(variant);
    sequence.reverse();
  }
} finally {
  await browser.close();
  server.close();
}
