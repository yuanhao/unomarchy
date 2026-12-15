// Verify the actual fast pack and a repeat visit, without booting a guest.
// IMG=arch-next.erofs HARDWARE_GPU=1 node test/fast-pack.test.mjs
import assert from "node:assert/strict";
import { openSync, readSync, statSync, closeSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { launchBrowser } from "./browser.mjs";

const root = new URL("../", import.meta.url);
const image = process.env.IMG || "arch.erofs";
assert(/^[\w.-]+\.erofs$/.test(image));
const pack = image.replace(/\.erofs$/, ".fast.pack");
const file = openSync(new URL(pack, root), "r");
const header = Buffer.alloc(16);
assert.equal(readSync(file, header), 16);
assert.equal(header.toString("ascii", 0, 8), "UNOPACK1");
const chunk = header.readUInt32LE(8),
  count = header.readUInt32LE(12);
assert.equal(chunk, 262144);
assert.equal(statSync(new URL(pack, root)).size, 16 + count * (chunk + 4));
const index = Buffer.alloc(count * 4);
assert.equal(readSync(file, index), index.length);
closeSync(file);
const source = openSync(new URL(image, root), "r");
const requests = Array.from({ length: count }, (_, i) => {
  const start = index.readUInt32LE(i * 4) * chunk;
  const buf = Buffer.alloc(chunk);
  const bytes = readSync(source, buf, 0, chunk, start);
  assert(bytes > 0);
  return {
    start,
    end: start + bytes - 1,
    hash: createHash("sha256").update(buf.subarray(0, bytes)).digest("hex"),
  };
});
closeSync(source);
const PORT = process.env.PORT || "29749";
const origin = "http://127.0.0.1:" + PORT;
const srv = spawn(process.execPath, ["serve.mjs"], { cwd: root, env: { ...process.env, PORT } });
let browser;
try {
  const started = await Promise.race([
    once(srv.stdout, "data").then(() => true),
    once(srv, "exit").then(() => false),
  ]);
  assert(started, "Server could not start");
  browser = await launchBrowser();
  const page = await browser.newPage();
  for (let visit = 0; visit < 2; visit++) {
    await page.goto(origin + "/config.js");
    const result = await page.evaluate(
      async ({ image, requests }) => {
        const sw = navigator.serviceWorker;
        await sw.register("/sw.js");
        await sw.ready;
        if (!sw.controller)
          await new Promise((resolve) => sw.addEventListener("controllerchange", resolve, { once: true }));
        sw.controller.postMessage({ type: "image", image, fast: true });
        const read = async ({ start, end, hash }) => {
          const res = await fetch("/" + image + "?pack=fast", {
            headers: { range: "bytes=" + start + "-" + end },
          });
          if (res.status !== 206) throw Error("Range returned " + res.status);
          const digest = await crypto.subtle.digest("SHA-256", await res.arrayBuffer());
          const hex = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, "0")).join("");
          if (hex !== hash) throw Error("Image mismatch at " + start);
        };
        for (let i = 0; i < requests.length; i += 4) await Promise.all(requests.slice(i, i + 4).map(read));
        for (let i = 0; i < 100; i++) {
          const info = await new Promise((resolve) => {
            sw.addEventListener("message", (e) => resolve(e.data.stats[image + "~fast"]), { once: true });
            sw.controller.postMessage({ type: "stats" });
          });
          if (info?.state === "stored") return info;
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        throw Error("No saved pack");
      },
      { image, requests },
    );
    const stats = await (await fetch(origin + "/stats")).json();
    assert.equal(stats["/" + pack].requests, 1);
    assert.equal(stats["/" + image]?.requests || 0, 0);
    assert.equal(result.fromNetwork, 0);
    console.log({ visit, verified: count, packDownloads: 1, imageDownloads: 0 });
  }
} finally {
  await browser?.close();
  srv.kill();
}
