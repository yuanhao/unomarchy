// Record the 64 KiB reads of a clean desktop and/or all three standalone apps.
//   node tools/make-compact-packs.mjs arch-next.erofs [compact|solo]
// Use a fresh loopback server and no worker cache or guest network. The regular
// 256 KiB packs are separate artifacts and can stay in place for fallback.
import { once } from "node:events";
import { spawn } from "node:child_process";
import { openSync, closeSync, readSync, writeFileSync, renameSync, statSync } from "node:fs";
import { chromium } from "playwright";

const root = new URL("../", import.meta.url);
const image = process.argv[2] || "arch.erofs";
const modes = process.argv[3] ? [process.argv[3]] : ["compact", "solo"];
const port = process.env.PORT || "28764";
const origin = "http://127.0.0.1:" + port;
const chunk = 65536;
if (!/^[\w-]+\.erofs$/.test(image) || modes.some(m => !["compact","solo"].includes(m)))
  throw Error("Expected an image name and optional compact or solo mode");
const input = new URL(image, root);
const size = statSync(input).size;

function save(mode, ranges) {
  const index = new Set();
  for (const [a, b] of ranges) {
    if (!(a >= 0 && b >= a && b < size)) throw Error("Invalid recorded range");
    for (let i = Math.floor(a / chunk); i <= Math.floor(b / chunk); i++) index.add(i);
  }
  if (!index.size || ranges[0][1] !== chunk - 1) throw Error("Expected unbundled 64 KiB guest reads");
  const header = Buffer.alloc(16 + 4 * index.size);
  header.write("UNOPACK1");
  header.writeUInt32LE(chunk, 8);
  header.writeUInt32LE(index.size, 12);
  let offset = 16;
  for (const n of index) { header.writeUInt32LE(n, offset); offset += 4; }
  const name = image.replace(/\.erofs$/, "." + mode + ".pack");
  const temp = new URL(name + "." + process.pid + ".tmp", root);
  const src = openSync(input, "r");
  const dst = openSync(temp, "wx");
  try {
    writeFileSync(dst, header);
    const data = Buffer.alloc(chunk);
    for (const n of index) {
      data.fill(0);
      if (readSync(src, data, 0, chunk, n * chunk) !== Math.min(chunk, size - n * chunk)) throw Error("Short image read");
      writeFileSync(dst, data);
    }
  } finally { closeSync(src); closeSync(dst); }
  renameSync(temp, new URL(name, root));
  console.log(name, index.size, "chunks", index.size * chunk + header.length, "bytes");
}

const server = spawn(process.execPath, ["serve.mjs"], {
  cwd: root, env: { ...process.env, IMAGE: image, PORT: port, COMPACT_PACK: "1", SOLO_PACK: "1" },
  stdio: ["ignore", "pipe", "inherit"]
});
let browser;
try {
  const started = await Promise.race([once(server.stdout, "data").then(() => true), once(server, "exit").then(() => false)]);
  if (!started) throw Error("Unable to start local server");
  browser = await chromium.launch({ args: ["--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] });
  const readRanges = async () => (await fetch(origin + "/stats?order=1")).json();
  for (const mode of modes) {
    const initial = (await readRanges()).length;
    const paths = mode === "solo" ? ["/app/terminal", "/app/vim", "/app/python"] : ["/desktop?keep=0&sw=0&net=0&warm=0"];
    for (const path of paths) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      // Both routes must reach the server directly to record the guest's reads.
      await page.addInitScript(() => Object.defineProperty(navigator, "serviceWorker", { value: undefined }));
      await page.route("**/*", route => {
        const url = new URL(route.request().url());
        return url.origin === origin && url.pathname !== "/geo" ? route.continue() : route.abort();
      });
      await page.goto(origin + path);
      if (mode === "solo") {
        await page.waitForFunction(() => document.getElementById("waiting")?.hidden, null, { timeout: 90000 });
      } else {
        await page.waitForFunction(() => window.bootErr || (window.readyMs && window.mark.icons && window.mark.wallpaper),
          null, { timeout: 180000 });
        const error = await page.evaluate(() => window.bootErr);
        if (error) throw Error(error);
        await page.keyboard.press("Alt+Enter");
        await page.waitForFunction(() => window.mark.window, null, { timeout: 30000 });
        for (const key of ["Alt+Space", "Alt+k"]) {
          await page.keyboard.press(key);
          await page.waitForTimeout(3000);
          await page.keyboard.press("Escape");
        }
        await page.evaluate(() => window.picker.open("themes"));
        await page.waitForTimeout(4000);
      }
      await page.waitForTimeout(500);
      await page.close();
    }
    save(mode, (await readRanges()).slice(initial));
  }
} finally { await browser?.close(); server.kill(); }
