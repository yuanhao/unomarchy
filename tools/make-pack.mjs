// Builds the boot pack for an image: the chunks a start reads, in the order it reads them (see sw.js).
// It boots the image in a headless browser against the local server, opens a terminal and the
// launcher so those are in the pack too, and writes <image>.pack beside the image.
//   node tools/make-pack.mjs [desktop.erofs]
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { openSync, readSync, writeSync, closeSync, statSync, renameSync } from "node:fs";

const ROOT = fileURLToPath(new URL("..", import.meta.url)), IMG = process.argv[2] || "desktop.erofs", PORT = process.env.PORT || "8796", CHUNK = 262144;
const srv = spawn(process.execPath, [ROOT + "serve.mjs"], { env: { ...process.env, PORT }, stdio: ["ignore", "ignore", "inherit"] }); await new Promise((r) => setTimeout(r, 1200));
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
let ranges;
try { const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`http://localhost:${PORT}/?image=${IMG}&sw=0&net=0`);
  await page.waitForFunction(() => window.bootErr || document.body.classList.contains("ready"), null, { timeout: 300000 });
  const err = await page.evaluate(() => window.bootErr); if (err) throw new Error(err);
  await page.waitForTimeout(8000); await page.click("#screen");
  await page.keyboard.down("Alt"); await page.keyboard.press("Enter"); await page.keyboard.up("Alt"); await page.waitForTimeout(10000);     // a terminal
  await page.keyboard.down("Alt"); await page.keyboard.press("Space"); await page.keyboard.up("Alt"); await page.waitForTimeout(10000); await page.keyboard.press("Escape");   // the launcher
  await page.waitForTimeout(3000);
  ranges = await (await fetch(`http://localhost:${PORT}/stats?order=1`)).json();
} finally { await browser.close(); srv.kill(); }

const size = statSync(ROOT + IMG).size, seen = new Set(), list = [];
for (const [a, b] of ranges) for (let c = Math.floor(a / CHUNK); c <= Math.floor(b / CHUNK); c++) if (!seen.has(c)) { seen.add(c); list.push(c); }
const out = ROOT + IMG.replace(/\.erofs$/, ".pack"), fd = openSync(out + ".tmp", "w"), src = openSync(ROOT + IMG, "r");
const head = Buffer.alloc(16 + 4 * list.length); head.write("UNOPACK1", 0, "latin1"); head.writeUInt32LE(CHUNK, 8); head.writeUInt32LE(list.length, 12); list.forEach((c, i) => head.writeUInt32LE(c, 16 + 4 * i));
writeSync(fd, head); const buf = Buffer.alloc(CHUNK);
for (const c of list) { buf.fill(0); readSync(src, buf, 0, CHUNK, c * CHUNK); writeSync(fd, buf); }   // every chunk is written whole; the image's last one is padded
closeSync(fd); closeSync(src); renameSync(out + ".tmp", out);
console.log(`${out.split("/").pop()}: ${list.length} chunks, ${(statSync(out).size / 1048576).toFixed(0)} MB of a ${(size / 1048576).toFixed(0)} MB image (${ranges.length} range requests in the recorded start)`);
