import { createKernel } from "unkernel/node";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { vectorKernel } from "./arm-vector.mjs";
import { thresholdKernel } from "./arm-threshold.mjs";

const input = readFileSync(new URL("./check-vector.py", import.meta.url), "utf8");
for (const vector of [false, true]) {
  const kernel = vector ? await vectorKernel() : await thresholdKernel(131072);
  const vm = await createKernel({ kernel, distro: resolve("arch-next.erofs"),
    worker: true, shm: true, cpus: 4, memoryMiB: 2048, jit: false });
  try {
    const r = await vm.exec("python3", ["-"], { input, signal: AbortSignal.timeout(120000) });
    if (r.exitCode || String(r.stdout).trim() !== "1904")
      throw Error(String(r.stderr).slice(-600) || "Incomplete vector checks");
    console.log(vector ? "SIMD" : "stock", "passed 1904 cases");
  } finally { vm.stop(); }
}
