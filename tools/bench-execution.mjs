// Node 24 --experimental-wasm-jspi. Supply a local SQLite image and one or
// more complete SDK package directories. No guest network or persisted state.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";

const [disk, ...packages] = process.argv.slice(2);
assert(disk && packages.length);
const cpus = +(process.env.CPUS || 2);
const now = () => performance.now();
for (const [index, dir] of packages.entries()) {
  const pkg = JSON.parse(readFileSync(resolve(dir, "package.json")));
  const { createKernel } = await import(pathToFileURL(resolve(dir, "dist/node.mjs")));
  const start = now();
  const vm = await createKernel({ distro: resolve(disk), cpus, memoryMiB: 512, worker: true });
  try {
    const boot = now() - start;
    const sql = async (n) => {
      const t = now();
      const cmd =
        "WITH RECURSIVE a(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM a WHERE x<" + n + ") SELECT sum(x) FROM a";
      const r = await vm.exec("sqlite3", [":memory:", cmd], { signal: AbortSignal.timeout(30000) });
      assert.equal(r.exitCode, 0);
      assert.equal(r.stdout.trim(), String((n * (n + 1)) / 2));
      return Math.round((now() - t) * 10) / 10;
    };
    await sql(10000);
    const single = [];
    for (let i = 0; i < 5; i++) single.push(await sql(50000));
    console.log(JSON.stringify({ version: pkg.version, cpus, index, boot, single }));
    if (process.env.CPU_ONLY) continue;
    const policies = ["fixed", "adaptive", "short"];
    if (index % 2) policies.reverse();
    for (const policy of policies) {
      // Simulate foreground requests while two lanes consume a finite
      // queue of identical, independent background jobs. Never cancel work.
      const begin = now(),
        foreground = [];
      let active = 0,
        until = 0,
        next = 0,
        finished = 0,
        overlap = 0;
      const lane = async (id) => {
        while (next < 32) {
          while (policy !== "fixed" && id === 1 && (active || now() < until)) await sleep(5);
          if (next >= 32) break;
          next++;
          await sql(10000);
          finished++;
        }
      };
      const interactive = async () => {
        for (let i = 0; i < 16; i++) {
          await sleep(i % 4 === 0 ? 110 : 20);
          if (finished < 32) overlap++;
          active++;
          foreground.push(await sql(10));
          active--;
          until = now() + (policy === "short" ? 0 : 45);
        }
      };
      const background = Promise.all([lane(0), lane(1)]).then(() => now() - begin);
      await interactive();
      const backgroundMs = await background;
      assert.equal(finished, 32);
      console.log(
        JSON.stringify({
          version: pkg.version,
          cpus,
          index,
          policy,
          overlap,
          foreground,
          backgroundMs,
          total: now() - begin,
        }),
      );
    }
  } finally {
    vm.stop();
    await vm.exited;
  }
}
