// Local, disposable Linux guest. No port forwarded to the host.
import { createKernel } from "unkernel/node";
import { resolve } from "node:path";
import { fixture } from "./browser-workload.mjs";
const html = fixture.split("const gaps=")[0] + `
addEventListener("pageshow", e => {
  const prior = sessionStorage.getItem("back");
  if (prior) {
    const backMs = Date.now()-Number(prior);
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      fetch("/done?"+encodeURIComponent(JSON.stringify({...result, restored:e.persisted,
      backMs, framesMs:Date.now()-Number(prior), firstMs:Number(sessionStorage.getItem("first"))})));
    }));
  } else {
    sessionStorage.setItem("first",performance.now());
    setTimeout(()=>location.href="/next.html",500);
  }
});
</script>`;
const next = '<script>onpageshow=()=>setTimeout(()=>{sessionStorage.setItem("back",Date.now());history.back()},500)</script>';
const vm = await createKernel({ distro:resolve("arch-next.erofs"),worker:true,shm:true,cpus:4,memoryMiB:2048 });
async function sh(cmd, input) {
  const r = await vm.exec("bash",["-c","export XDG_RUNTIME_DIR=/tmp/xdg; "+cmd],{input,signal:AbortSignal.timeout(120000)});
  if (r.exitCode) throw Error(String(r.stderr).slice(-600));
  return String(r.stdout);
}
try {
  await sh("mkdir -m700 /tmp/xdg /tmp/pages; sed -i '/^--password-store=/d' ~/.config/chromium-flags.conf; echo --password-store=basic >> ~/.config/chromium-flags.conf; touch /tmp/pages/favicon.ico");
  await sh("cat >/tmp/pages/next.html",next);
  await sh("python3 -m http.server 8765 --bind 127.0.0.1 --directory /tmp/pages >/tmp/log 2>&1 </dev/null &");
  let trial = 0;
  for (const rows of [2000,10000]) for (const stock of [false,true,true,false]) {
    const flags = stock ? "" : "--disable-features=BackForwardCache";
    await sh("cat >/tmp/pages/index.html",html.replace("i<2000;i++","i<"+rows+";i++"));
    const t = performance.now();
    const report = await sh(`
      : >/tmp/log
      chromium --headless=new --user-data-dir=/tmp/history-${++trial} ${flags} http://127.0.0.1:8765/ >/tmp/out 2>&1 &
      pid=$!
      for i in {1..200}; do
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
    if (data.sum!==59628255 || data.height!==18*rows) throw Error("Incomplete workload");
    console.log(JSON.stringify({stock,rows,ms:Math.round(performance.now()-t),...data}));
  }
} finally { vm.stop(); }
