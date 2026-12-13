// node --experimental-wasm-jspi tools/bench-launcher.mjs arch-next.erofs
// Isolate competition from launcher jobs. No Wland, service worker or desktop.
import { createKernel } from "unkernel/node";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { launcherRefresh } from "../site/fast-performance.mjs";
import { fixture } from "./browser-workload.mjs";

const source = readFileSync(new URL("../site/fast.mjs", import.meta.url), "utf8");
const script = name => source.split("const " + name + " = String.raw`")[1].split("`;")[0];
const html = fixture.split("const gaps=")[0] + 'document.title="DONE"+JSON.stringify(result);</script>';
const setup = "export XDG_RUNTIME_DIR=/tmp/xdg PATH=/usr/share/omarchy/bin:$PATH; ";
const digest = text => createHash("sha256").update(text).digest("hex").slice(0,16);
async function run(defer, pair) {
  const vm = await createKernel({ distro: resolve(process.argv[2]), worker:true, shm:true, cpus:4, memoryMiB:2048 });
  try {
    async function sh(cmd, input) {
      const r = await vm.exec("bash", ["-c", setup + cmd], { input, signal: AbortSignal.timeout(120000) });
      if (r.exitCode) throw Error(String(r.stderr).slice(-400));
      return String(r.stdout);
    }
    await sh("mkdir -m700 /tmp/xdg; sed -i '/^--password-store=/d' ~/.config/chromium-flags.conf; echo --password-store=basic >> ~/.config/chromium-flags.conf; cat >/tmp/test.html", html);
    const apps = JSON.parse(await sh("python3 -",script("APPS_PY")));
    const names = [...new Set(apps.map(a=>a.icon).filter(Boolean))];
    const jobs = [];
    // A guest command may fail before Chromium exits. Observe the rejection
    // immediately and propagate it when collecting both jobs below.
    function enqueue(job) {
      job.catch(() => {});
      jobs.push(job);
    }
    const launcher = launcherRefresh(defer);
    const t = performance.now();
    const browser = sh("chromium --headless=new --dump-dom file:///tmp/test.html");
    launcher.start({cached:true,
      versions: () => enqueue(sh("omarchy-launch-versions")),
      icons: () => enqueue(sh("python3 - '"+JSON.stringify(names).replaceAll("'","'\\''")+"'",script("ICONS_PY")))
    });
    let dom;
    try { dom = await browser; } finally { launcher.demand(); }
    const ms = Math.round(performance.now()-t);
    const [versions,icons] = await Promise.all(jobs);
    const result = JSON.parse(dom.match(/<title>DONE(.*?)<\/title>/)?.[1] || "null");
    if (result?.sum !== 59628255 || !(result.height>0) || !versions.trim() || !Object.keys(JSON.parse(icons)).length) throw Error("Incomplete workload");
    console.log(JSON.stringify({pair,defer,ms,allMs:Math.round(performance.now()-t),...result,versions:digest(versions),icons:digest(icons)}));
  } finally { vm.stop(); }
}
for (let pair=1;pair<=5;pair++) for (const defer of pair%2 ? [false,true] : [true,false]) await run(defer,pair);
