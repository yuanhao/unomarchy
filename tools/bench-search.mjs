// Offline GPU desktop comparison. The production fixture is unchanged. Add
// a marker to a temporary copy only and check each query before painting it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { launchBrowser } from "../test/browser.mjs";

const port = Number(process.env.PORT || 19186);
const order = process.argv.slice(2);
assert(order.length && order.every(m => m === "stock" || m === "combined"));
const source = readFileSync(new URL("../site/assets/typing.html", import.meta.url), "utf8");
const fixture = source.replace("</script>", `
const marker = document.body.appendChild(document.createElement("div"));
marker.style.cssText = "position:fixed;inset:0 auto auto 0;width:70px;height:70px;z-index:10";
let n = 0;
function mark() {
  const pos = n % 8;
  const want = ["","l","la","lak","lake","lak","la","l"][pos];
  const count = [16000,6000,4000,2000,2000,2000,4000,6000][pos];
  if (input.value !== want || !document.querySelector("#summary").textContent.startsWith(count.toLocaleString()+" matches")) {
    document.title = "Wrong result "+input.value+" "+document.querySelector("#summary").textContent;
    return;
  }
  marker.style.backgroundColor = "rgb("+(30+n++*4)+",149,87)";
}
input.addEventListener("input", mark);
mark();
</script>`);
const browser = await launchBrowser();
try {
  for (const [index,mode] of order.entries()) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    try {
      const flags = mode === "combined" ? "&js=early" : "";
      await page.goto("http://127.0.0.1:"+port+"/desktop?keep=0&sw=0&net=0&gpu=1&idle=0&warm=0&track=0&scroll=instant"+flags);
      await page.waitForFunction(() => window.readyMs || window.bootErr, null, {timeout:180000});
      await page.evaluate(async html => {
        if (window.bootErr || window.kept().kept) throw Error("Expected disposable boot");
        const r = await window.vm.exec("bash",["-ec","cat >/tmp/search.html"],{input:html});
        if (r.exitCode) throw Error("Writing search page failed");
        await window.sh("setsid -f chromium --app=file:///tmp/search.html >/dev/null 2>&1 </dev/null");
        const ctx = document.createElement("canvas").getContext("2d",{willReadFrequently:true});
        window.addEventListener("keydown", () => { window.sent = performance.now(); }, true);
        window.matchesPixel = n => {
          const w = tiler.windows().find(w=>/chrom/i.test(w.appId));
          if (w?.title.includes("Wrong result")) throw Error(w.title);
          if (!w?.focused || !gpuStat.images) return false;
          const c = [...tiler.frame(w.key).querySelectorAll("canvas")].sort((a,b)=>b.width*b.height-a.width*a.height)[0];
          if (!c?.width) return false;
          ctx.drawImage(c,35,35,1,1,0,0,1,1);
          const [red,g,b] = ctx.getImageData(0,0,1,1).data;
          if (Math.abs(red-30-n*4)>1 || Math.abs(g-149)>1 || Math.abs(b-87)>1) return false;
          return n ? performance.now()-window.sent : true;
        };
      },fixture);
      await page.waitForFunction(() => window.matchesPixel(0), null, {timeout:120000});
      await page.waitForTimeout(1000);
      const samples = [];
      for (let i=0; i<40; i++) {
        await page.keyboard.press(["l","a","k","e","Backspace","Backspace","Backspace","Backspace"][i%8]);
        const found = await page.waitForFunction(n => window.matchesPixel(n), i+1, {timeout:10000});
        const ms = await found.jsonValue();
        assert(Number.isFinite(ms) && ms>0);
        samples.push(+ms.toFixed(2));
        await page.waitForTimeout(80);
      }
      console.log(JSON.stringify({index,mode,samples}));
    } catch (error) {
      console.error(await page.evaluate(()=>window.tiler?.windows()));
      throw error;
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
