// Local-only diagnostic routes. Never rewrite the dependency on disk.
import { readFileSync } from "node:fs";
import { buildSync } from "esbuild";
import { fileURLToPath } from "node:url";
import { withBaseThreshold, withWebSampler } from "./web-sampler.mjs";

const read = path => readFileSync(new URL(path,import.meta.url), "utf8");
const mode = process.env.JIT_COST ?? "auto";
if (!["auto","base"].includes(mode)) throw Error("Use JIT_COST=auto or base");
const probe = buildSync({
  entryPoints:[fileURLToPath(new URL("./scroll-probe.mjs", import.meta.url))],
  define:{__JIT_COST__:JSON.stringify(mode)},
  bundle:true, write:false, format:"esm"
}).outputFiles[0].text;
const worker = read("../node_modules/unkernel/dist/web.mjs");
const routes = new Map([
  ["/scroll-test", ["text/html", read("../site/fast.html") + '<script type="module" src="/scroll-probe.mjs"></script>']],
  ["/scroll-probe.mjs", ["text/javascript", probe]],
  ["/vendor/unkernel/web.mjs", ["text/javascript", withWebSampler(mode === "base" ? withBaseThreshold(worker) : worker)]],
  ["/fast.mjs", ["text/javascript", read("../site/fast.mjs").replace("profile: { insns:", "profile: { hz: 250, insns:")]]
]);
export function serveProbe(path, res, headers) {
  const route = routes.get(path);
  if (!route) return false;
  res.writeHead(200, {...headers,"content-type":route[0]+"; charset=utf-8","cache-control":"no-store"});
  res.end(route[1]);
  return true;
}
