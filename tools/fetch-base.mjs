// Fetches unkernel's Debian base image (the one the pinned unkernel version publishes) to debian-base.erofs.
//   node tools/fetch-base.mjs
import { fetchDistro } from "unkernel";
import { copyFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const path = await fetchDistro("debian", { onProgress: (p) => p.stage === "download" && p.total && process.stdout.write(`\r${Math.round((100 * p.loaded) / p.total)}%`) });
copyFileSync(path, fileURLToPath(new URL("../debian-base.erofs", import.meta.url)));
console.log("\ndebian-base.erofs");
