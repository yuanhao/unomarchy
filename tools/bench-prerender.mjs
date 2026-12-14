// Local, disposable Linux guest. No port forwarded to the host.
import { createKernel } from "unkernel/node";
import { resolve } from "node:path";
import { fixture } from "./browser-workload.mjs";
const target = fixture.split("const gaps=")[0] + `
function ready(){
  const nav = performance.getEntriesByType("navigation")[0];
  const activation = nav.activationStart;
  const elapsed = () => performance.now()-activation;
  const readyMs = elapsed();
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    fetch("/done?"+encodeURIComponent(JSON.stringify({...result,activation,readyMs,framesMs:elapsed()})));
  }));
}
if (document.prerendering) document.addEventListener("prerenderingchange",ready,{once:true});
else addEventListener("pageshow",ready,{once:true});
</script>`;
function source(preload) {
  const rules = '<script type="speculationrules">{"prerender":[{"source":"list","urls":["/target.html"]}]}</script>';
  return (preload ? rules : "") + '<a href="/target.html">open</a><script>onload=()=>setTimeout(()=>document.querySelector("a").click(),12000)</script>';
}
const vm = await createKernel({ distro:resolve("arch-next.erofs"),worker:true,shm:true,cpus:4,memoryMiB:2048 });
async function sh(cmd, input) {
  const r = await vm.exec("bash",["-c","export XDG_RUNTIME_DIR=/tmp/xdg; "+cmd],{input,signal:AbortSignal.timeout(120000)});
  if (r.exitCode) throw Error(String(r.stderr).slice(-600));
  return String(r.stdout);
}
try {
  await sh("mkdir -m700 /tmp/xdg /tmp/pages; sed -i '/^--password-store=/d' ~/.config/chromium-flags.conf; echo --password-store=basic >> ~/.config/chromium-flags.conf; cat >/tmp/pages/target.html",target);

  await sh("python3 -m http.server 8765 --bind 127.0.0.1 --directory /tmp/pages >/tmp/log 2>&1 </dev/null &");
  for (const preload of [false,true,true,false]) {
    await sh("cat >/tmp/pages/index.html",source(preload));
    const t = performance.now();
    const report = await sh(`
      : >/tmp/log
      chromium --headless=new --user-data-dir=/tmp/profile-$RANDOM http://127.0.0.1:8765/ >/tmp/out 2>&1 &
      pid=$!
      for i in {1..145}; do
        if grep -q '/done?' /tmp/log; then break; fi
        sleep 0.3
      done
      kill "$pid" 2>/dev/null
      wait "$pid" || true
      cat /tmp/log
    `);
    const match = report.match(/GET \/done\?([^ ]+)/);
    if (!match) throw Error(report.slice(-500));
    const data = JSON.parse(decodeURIComponent(match[1]));
    if (data.sum!==59628255 || !(data.height>0)) throw Error("Incomplete workload");
    console.log(JSON.stringify({preload,ms:Math.round(performance.now()-t),...data}));
  }
} finally { vm.stop(); }
