// Run against serve.mjs. Only this test page receives the diagnostic hooks.
// A guest-side marker changes after verifying the filter and result count.
// Canvas visibility is a proxy for presentation. GPU completion is not timed.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { launchBrowser } from "../test/browser.mjs";

const port = Number(process.env.PORT || 19186);
const runs = Number(process.env.RUNS || 1);

const source = readFileSync(new URL("./search.html", import.meta.url), "utf8");
const fixture = source.replace(
  "</script>",
  `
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
</script>`,
);
function summarize({ framesLog, ticks, tasks }, start, scroll, samples) {
  function stats(list) {
    const sorted = [...list].sort((a, b) => a - b);
    const pct = (p) => (sorted.length ? +sorted[Math.ceil(p * sorted.length) - 1].toFixed(2) : null);
    return {
      n: sorted.length,
      p50: pct(0.5),
      p95: pct(0.95),
      p99: pct(0.99),
      over100: sorted.filter((t) => t > 100).length,
    };
  }
  const spans = (times) => stats(times.slice(1).map((t, i) => t - times[i]));
  const phase = (begin, end) => {
    const within = (t) => t >= begin && t < end;
    const groups = new Map();
    for (const f of framesLog.filter((f) => within(f.time))) {
      if (!groups.has(f.surface)) groups.set(f.surface, []);
      groups.get(f.surface).push(f);
    }
    const surfaces = {};
    for (const [key, frames] of groups) {
      const area = frames.map((f) => {
        let sum = 0;
        for (let i = 0; i < f.damage.length; i += 4) sum += f.damage[i + 2] * f.damage[i + 3];
        return Math.min(1, sum / (f.width * f.height));
      });
      surfaces[key] = {
        commits: frames.length,
        gaps: spans(frames.map((f) => f.time)),
        resolve: stats(frames.map((f) => f.resolve).filter(Number.isFinite)),
        submit: stats(frames.map((f) => f.submit).filter(Number.isFinite)),
        partial: area.filter((a) => a > 0 && a < 1).length,
      };
    }
    return { surfaces, refresh: spans(ticks.filter(within)), longTasks: tasks.filter(([t]) => within(t)).length };
  };
  return { keyToCanvas: stats(samples), typing: phase(start, scroll), scroll: phase(scroll, Infinity) };
}
const browser = await launchBrowser();
try {
  for (let index = 0; index < runs; index++) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    try {
      const flags = "&mem=2048&cpus=2";
      page.on("pageerror", (e) => console.error(e.message.slice(0, 200)));
      page.on("console", (m) => {
        if (process.env.DEBUG_FRAMES) console.error(m.text().slice(0, 160));
      });
      console.error("Running", index);
      await page.route("**/fast.mjs", async (route) => {
        const response = await route.fetch();
        const text = await response.text();
        const body = text
          .replace(
            "resolve(ref) { gpuStat.commits++;",
            `resolve(ref,info) {
          const frame = {time:performance.now(),surface:info.conn+"/"+info.surface, width:ref.width,height:ref.height,flags:ref.flags,damage:[...info.damage]};
          framesLog.push(frame); gpuStat.commits++;`,
          )
          .replace(
            "if (img) gpuStat.images++;",
            `
          frame.resolve = performance.now()-frame.time;
          if (img) {gpuStat.images++; bitmapFrames.set(img,frame);}`,
          );
        assert(body.includes("bitmapFrames.set") && body.includes("framesLog.push"));
        await route.fulfill({ response, body });
      });
      await page.addInitScript(() => {
        const orig = window.fetch;
        window.fetch = (input, ...args) =>
          input === "/geo" ? Promise.resolve(Response.json({})) : orig(input, ...args);
        window.framesLog = [];
        window.ticks = [];
        window.tasks = [];
        window.bitmapFrames = new WeakMap();
        requestAnimationFrame(function tick(t) {
          ticks.push(t);
          requestAnimationFrame(tick);
        });
        new PerformanceObserver((e) =>
          tasks.push(...e.getEntries().map((t) => [t.startTime, t.duration])),
        ).observe({ type: "longtask" });
        for (const ctx of [WebGLRenderingContext, WebGL2RenderingContext, CanvasRenderingContext2D]) {
          for (const name of ctx === CanvasRenderingContext2D ? ["drawImage"] : ["texImage2D", "texSubImage2D"]) {
            const original = ctx.prototype[name];
            ctx.prototype[name] = function (...args) {
              const frame = bitmapFrames.get(name === "drawImage" ? args[0] : args.at(-1));
              if (!frame) return original.apply(this, args);
              const t = performance.now(),
                result = original.apply(this, args);
              frame.submit = (frame.submit || 0) + performance.now() - t;
              frame.path = name;
              return result;
            };
          }
        }
      });
      await page.goto(
        "http://127.0.0.1:" +
          port +
          "/desktop?keep=0&sw=0&net=0&gpu=1&idle=0&warm=0&track=0&scroll=instant" +
          flags,
      );
      await page.waitForFunction(() => window.readyMs || window.bootErr, null, { timeout: 260000 });
      console.error("ready", await page.evaluate(() => window.readyMs || window.bootErr));
      await page.evaluate(async (html) => {
        if (window.bootErr || window.kept().kept) throw Error("Expected disposable boot");
        const r = await window.vm.exec("bash", ["-ec", "cat >/tmp/search.html"], { input: html });
        if (r.exitCode) throw Error("Writing search page failed");
        await window.sh("setsid -f chromium --app=file:///tmp/search.html >/dev/null 2>&1 </dev/null");
        const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
        window.addEventListener(
          "keydown",
          () => {
            window.sent = performance.now();
          },
          true,
        );
        let checked = -1;
        window.matchesPixel = (n) => {
          const w = tiler.windows().find((w) => /chrom/i.test(w.appId));
          if (w?.title.includes("Wrong result")) throw Error(w.title);
          if (!w?.focused || !gpuStat.images) return false;
          const c = [...tiler.frame(w.key).querySelectorAll("canvas")].sort(
            (a, b) => b.width * b.height - a.width * a.height,
          )[0];
          if (!c?.width || checked === gpuStat.images) return false;
          checked = gpuStat.images;
          ctx.drawImage(c, 35, 35, 1, 1, 0, 0, 1, 1);
          const [red, g, b] = ctx.getImageData(0, 0, 1, 1).data;
          if (Math.abs(red - 30 - n * 4) > 1 || Math.abs(g - 149) > 1 || Math.abs(b - 87) > 1) return false;
          return n ? performance.now() - window.sent : true;
        };
      }, fixture);
      await page.waitForFunction(() => window.matchesPixel(0), null, { timeout: 280000 });
      await page.waitForTimeout(1500);
      console.error("app ready", await page.evaluate(() => performance.now()));
      const start = await page.evaluate(() => performance.now());
      const samples = [];
      for (let i = 0; i < 24; i++) {
        await page.keyboard.press(
          ["l", "a", "k", "e", "Backspace", "Backspace", "Backspace", "Backspace"][i % 8],
        );
        const found = await page.waitForFunction((n) => window.matchesPixel(n), i + 1, { timeout: 30000 });
        const ms = await found.jsonValue();
        assert(Number.isFinite(ms) && ms > 0);
        samples.push(+ms.toFixed(2));
        if (i % 8 === 0) console.error("sample", i, ms);
        await page.waitForTimeout(80);
      }
      const scroll = await page.evaluate(() => performance.now());
      await page.mouse.move(600, 490);
      for (let i = 0; i < 72; i++) {
        await page.mouse.wheel(0, i % 48 < 24 ? 96 : -96);
        await page.waitForTimeout(22);
      }
      await page.waitForTimeout(500);
      const data = await page.evaluate(() => ({ framesLog, ticks, tasks, readyMs }));
      const summary = summarize(data, start, scroll, samples);
      console.log(JSON.stringify({ index, samples, start, scroll, summary, ...data }));
    } catch (error) {
      console.error(
        await page.evaluate(() => [
          window.tiler?.windows(),
          window.gpuStat,
          JSON.stringify(window.framesLog?.slice(-2)),
        ]),
      );
      console.error(
        "Partial trace",
        JSON.stringify(
          await page.evaluate(() => ({
            ready: window.readyMs,
            frames: window.framesLog?.length,
            tasks: window.tasks?.length,
            last: window.framesLog?.slice(-3),
            bootErr: window.bootErr,
          })),
        ),
      );
      throw error;
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
