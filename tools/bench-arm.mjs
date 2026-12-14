// node --experimental-wasm-jspi tools/bench-arm.mjs [pairs]
import { originalSmp, narrowSlots } from "./arm-slots.mjs";
import { createKernel } from "unkernel/node";
import { resolve } from "node:path";
import { fixture } from "./browser-workload.mjs";

const html = fixture.split("const gaps=")[0] + 'document.title="DONE"+JSON.stringify(result);</script>';
const setup = "export XDG_RUNTIME_DIR=/tmp/xdg PATH=/usr/share/omarchy/bin:$PATH; ";
const pairs = Number(process.argv[2] ?? 4);
if (!Number.isSafeInteger(pairs) || pairs < 1) throw Error("Expected a positive pair count");
const original = await originalSmp();
const candidate = narrowSlots(original);
async function run(pair, variant) {
  const kernel = Uint8Array.from(variant === "stock" ? original : candidate);
  const vm = await createKernel({ kernel, distro: resolve("arch-next.erofs"), worker:true, shm:true, cpus:4, memoryMiB:2048 });
  try {
    async function sh(cmd, input) {
      const r = await vm.exec("bash", ["-c", setup + cmd], { input, signal: AbortSignal.timeout(120000) });
      if (r.exitCode) throw Error(String(r.stderr).slice(-400));
      return String(r.stdout);
    }
    await sh("mkdir -m700 /tmp/xdg; sed -i '/^--password-store=/d' ~/.config/chromium-flags.conf; echo --password-store=basic >> ~/.config/chromium-flags.conf; cat >/tmp/test.html", html);
    const cpu = [];
    for (let i=0; i<3; i++) {
      const t = performance.now();
      const out = await sh("python3 -c 'print(sum((i*37)^i for i in range(200000)))'");
      if (Number(out) !== 739441442944) throw Error(out);
      cpu.push(Math.round(performance.now()-t));
    }
    const t = performance.now();
    const dom = await sh("chromium --headless=new --dump-dom file:///tmp/test.html");
    const ms = Math.round(performance.now()-t);
    const result = JSON.parse(dom.match(/<title>DONE(.*?)<\/title>/)?.[1] || "null");
    if (result?.sum !== 59628255 || !(result.height>0)) throw Error("Incomplete workload");
    console.log(JSON.stringify({pair,variant,cpu,ms,...result}));
  } finally { vm.stop(); }
}
for (let pair=1;pair<=pairs;pair++)
  for (const variant of pair%2 ? ["stock","slots"] : ["slots","stock"]) await run(pair,variant);
