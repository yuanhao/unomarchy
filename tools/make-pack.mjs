// Builds the boot pack for an image: the chunks a start reads, in the order it reads them (see sw.js).
// It boots the image in a headless browser against the local server, opens a terminal and the
// launcher so those are in the pack too, and writes <image>.pack beside the image. Then it opens the
// browser inside and writes what that read on top as <image>.more.pack, which the page fetches in the
// background once the desktop is up.
//   node tools/make-pack.mjs [arch.erofs]
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { openSync, readSync, writeSync, closeSync, statSync, renameSync } from "node:fs";

const ROOT = fileURLToPath(new URL("..", import.meta.url)), IMG = process.argv[2] || "arch.erofs", PORT = process.env.PORT || "8796", CHUNK = 262144;
const srv = spawn(process.execPath, [ROOT + "serve.mjs"], { env: { ...process.env, PORT }, stdio: ["ignore", "ignore", "inherit"] }); await new Promise((r) => setTimeout(r, 1200));
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
let ranges, moreRanges;
// --fast: the pack of the page-drawn shell (fast.html), which reads far less: <image>.fast.pack, nothing else.
if (process.argv.includes("--fast")) {
  try { const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`http://localhost:${PORT}/fast.html?image=${IMG}&sw=0&net=0`);
    await page.waitForFunction(() => window.bootErr || window.readyMs, null, { timeout: 300000 }); const err = await page.evaluate(() => window.bootErr); if (err) throw new Error(err);
    await page.waitForFunction(() => window.mark.icons && window.mark.wallpaper, null, { timeout: 120000 });
    await page.keyboard.press("Alt+Enter"); await page.waitForTimeout(5000);                                   // a terminal
    await page.keyboard.press("Alt+Space"); await page.waitForTimeout(4000); await page.keyboard.press("Escape");      // the menu and its guards
    await page.keyboard.press("Alt+Meta+Space"); await page.waitForTimeout(2000); await page.keyboard.press("Escape"); // the app grid
    await page.keyboard.press("Alt+k"); await page.waitForTimeout(8000); await page.keyboard.press("Escape");          // the keybindings list
    await page.evaluate(() => window.picker.open("themes")); await page.waitForTimeout(8000); await page.keyboard.press("Escape");
    ranges = await (await fetch(`http://localhost:${PORT}/stats?order=1`)).json();
  } finally { await browser.close(); srv.kill(); }
  const seen = new Set(), list = []; for (const [a, b] of ranges) for (let c = Math.floor(a / CHUNK); c <= Math.floor(b / CHUNK); c++) if (!seen.has(c)) { seen.add(c); list.push(c); }
  const out = ROOT + IMG.replace(/\.erofs$/, ".fast.pack"), fd = openSync(out + ".tmp", "w"), src = openSync(ROOT + IMG, "r");
  const head = Buffer.alloc(16 + 4 * list.length); head.write("UNOPACK1", 0, "latin1"); head.writeUInt32LE(CHUNK, 8); head.writeUInt32LE(list.length, 12); list.forEach((c, i) => head.writeUInt32LE(c, 16 + 4 * i));
  writeSync(fd, head); const buf = Buffer.alloc(CHUNK); for (const c of list) { buf.fill(0); readSync(src, buf, 0, CHUNK, c * CHUNK); writeSync(fd, buf); }
  closeSync(fd); closeSync(src); renameSync(out + ".tmp", out); console.log(`${out.split("/").pop()}: ${list.length} chunks, ${(statSync(out).size / 1048576).toFixed(0)} MB (${ranges.length} range requests in the recorded start)`);
  process.exit(0);
}
try { const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`http://localhost:${PORT}/index.html?image=${IMG}&sw=0&net=0`);
  await page.waitForFunction(() => window.bootErr || document.body.classList.contains("ready"), null, { timeout: 300000 });
  const err = await page.evaluate(() => window.bootErr); if (err) throw new Error(err);
  await page.waitForTimeout(8000); await page.click("#screen");
  await page.keyboard.down("Alt"); await page.keyboard.press("Enter"); await page.keyboard.up("Alt"); await page.waitForTimeout(10000);     // a terminal
  await page.keyboard.down("Alt"); await page.keyboard.press("Space"); await page.keyboard.up("Alt"); await page.waitForTimeout(10000); await page.keyboard.press("Escape");   // the launcher
  await page.waitForTimeout(3000);
  ranges = await (await fetch(`http://localhost:${PORT}/stats?order=1`)).json();
  await page.evaluate(() => window.sh(". ~/.desktop-env; omarchy-launch-browser >/dev/null 2>&1 &"));
  for (let i = 0; i < 90; i++) { await page.waitForTimeout(2000); if (/chrom/i.test(await page.evaluate(() => window.sh(". ~/.desktop-env; hyprctl -j clients | jq -r '.[].class'")))) break; }
  await page.waitForTimeout(25000);
  moreRanges = (await (await fetch(`http://localhost:${PORT}/stats?order=1`)).json()).slice(ranges.length);
} finally { await browser.close(); srv.kill(); }

const size = statSync(ROOT + IMG).size, seen = new Set();
const chunksOf = (rs) => { const list = []; for (const [a, b] of rs) for (let c = Math.floor(a / CHUNK); c <= Math.floor(b / CHUNK); c++) if (!seen.has(c)) { seen.add(c); list.push(c); } return list; };
const write = (list, suffix, note) => { const out = ROOT + IMG.replace(/\.erofs$/, suffix), fd = openSync(out + ".tmp", "w"), src = openSync(ROOT + IMG, "r");
  const head = Buffer.alloc(16 + 4 * list.length); head.write("UNOPACK1", 0, "latin1"); head.writeUInt32LE(CHUNK, 8); head.writeUInt32LE(list.length, 12); list.forEach((c, i) => head.writeUInt32LE(c, 16 + 4 * i));
  writeSync(fd, head); const buf = Buffer.alloc(CHUNK);
  for (const c of list) { buf.fill(0); readSync(src, buf, 0, CHUNK, c * CHUNK); writeSync(fd, buf); }   // every chunk is written whole; the image's last one is padded
  closeSync(fd); closeSync(src); renameSync(out + ".tmp", out);
  console.log(`${out.split("/").pop()}: ${list.length} chunks, ${(statSync(out).size / 1048576).toFixed(0)} MB of a ${(size / 1048576).toFixed(0)} MB image (${note})`); };
write(chunksOf(ranges), ".pack", `${ranges.length} range requests in the recorded start`);
write(chunksOf(moreRanges), ".more.pack", `${moreRanges.length} more when the browser opened`);
