// No external network, persistent guest disk, credentials or serialized output.
import * as runtime from "unkernel/node";
import { resolve } from "node:path";
import { openAsBlob } from "node:fs";
import { createHash } from "node:crypto";
import { agents } from "./agent-files.mjs";
import { runSnapshot } from "./snapshot-trial.mjs";

const [app,dir] = process.argv.slice(2);
if (!["pi","python"].includes(app) || (app==="pi" && !dir)) throw Error("Use python or pi PACK");
let file;
if (app==="pi") {
  file = await openAsBlob(resolve(dir,"pi"));
  const hash = createHash("sha256");
  for await (const chunk of file.stream()) hash.update(chunk);
  if (file.size!==agents.pi[0] || hash.digest("hex")!==agents.pi[1]) throw Error("Unexpected Pi build");
}
await runSnapshot(runtime,resolve("arch-next.erofs"),file,row=>console.log(JSON.stringify(row)));
