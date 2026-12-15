// Exercise the pinned presenter's GPU path in isolation. No node_modules edits.
// A synthetic producer emits either one commit or three per refresh.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { launchBrowser } from "../test/browser.mjs";

const source = readFileSync(new URL("../node_modules/wland/dist/present.mjs", import.meta.url), "utf8");
const anchor = "gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);";
assert.equal(source.split(anchor).length, 2, "Review the presenter before testing this version");
const experiment = source
  .replace(
    anchor,
    `
  if (commit.reuse && texImage && width===texW && height===texH) {
    gl.texSubImage2D(gl.TEXTURE_2D,0,commit.x,commit.y,gl.RGBA,gl.UNSIGNED_BYTE,image);
  } else {
    if(image.width!==width || image.height!==height) throw Error("missing base");
    ${anchor}
  }`,
  )
  .replace(
    "texImage = true;\n\t\t\t\tdraw();",
    `texImage = true;
  if (!commit.defer) draw();
  else if (!pending) pending=requestAnimationFrame(()=>{pending=0; draw();});`,
  )
  .replace("let texImage = false;", "let texImage = false, pending = 0;")
  .replace("gl.drawArrays(", "window.drawCount++; gl.drawArrays(");
assert(experiment.includes("if (!commit.defer)"));
const browser = await launchBrowser();
try {
  const page = await browser.newPage();
  const results = await page.evaluate(async (script) => {
    const url = URL.createObjectURL(new Blob([script], { type: "text/javascript" }));
    const { makeGLPresenter } = await import(url);
    URL.revokeObjectURL(url);
    const tick = () => new Promise(requestAnimationFrame);
    const runs = [];
    const width = 1024,
      height = 720;
    const canvas = document.body.appendChild(document.createElement("canvas"));
    canvas.width = width;
    canvas.height = height;
    const p = makeGLPresenter(canvas, console.log, () => {
      throw Error("context lost");
    });
    if (!p) throw Error("WebGL unavailable");
    const full = new OffscreenCanvas(width, height),
      tile = new OffscreenCanvas(160, 96);
    const complete = full.getContext("2d"),
      patch = tile.getContext("2d");
    const colors = ["#227733", "#3422da", "#e3d953", "#ff4499"];
    const reference = new OffscreenCanvas(width, height).getContext("2d");
    for (const burst of [1, 3]) {
      const modes = ["stock", "reuse", "crop", "pace", "both"];
      for (let rep = 0; rep < 2; rep++) {
        for (const mode of modes) {
          const defer = mode === "pace" || mode === "both",
            crop = mode === "crop" || mode === "both";
          reference.fillStyle = "#153137";
          reference.fillRect(0, 0, width, height);
          complete.drawImage(reference.canvas, 0, 0);
          const base = full.transferToImageBitmap();
          p.present({ width, height, format: "gpu", image: base });
          base.close();
          window.drawCount = 0;
          const gaps = [],
            calls = [];
          let pixels = 0,
            last = await tick();
          for (let j = 0; j < 36; j++) {
            for (let k = 0; k < burst; k++) {
              const i = j * burst + k,
                x = 13 + ((i * 61) % 830),
                y = 19 + ((i * 37) % 600);
              const color = colors[i % 4];
              reference.fillStyle = color;
              reference.fillRect(x, y, 160, 96);
              // Producer cost is separate. This approximates a renderer that
              // can resolve a subregion directly into a smaller bitmap.
              if (crop) {
                patch.fillStyle = color;
                patch.fillRect(0, 0, 160, 96);
              } else complete.drawImage(reference.canvas, 0, 0);
              const image = (crop ? tile : full).transferToImageBitmap();
              const t = performance.now();
              p.present({
                width,
                height,
                format: "gpu",
                image,
                defer,
                reuse: crop || mode === "reuse",
                x: crop ? x : 0,
                y: crop ? y : 0,
              });
              calls.push(performance.now() - t);
              pixels += image.width * image.height;
              image.close(); // release immediately even with a pending draw
            }
            const current = await tick();
            gaps.push(current - last);
            last = current;
          }
          const draws = window.drawCount;
          if (draws !== (defer ? 36 : 36 * burst)) throw Error("lost or extra draws");
          const { data } = p.readback(),
            expected = reference.getImageData(0, 0, width, height).data;
          if (data.length !== expected.length) throw Error("invalid size");
          for (let y = 0; y < height; y++) {
            for (let x = 0; x < width * 4; x++) {
              if (data[(height - 1 - y) * width * 4 + x] !== expected[y * width * 4 + x])
                throw Error(mode + " pixel mismatch at " + x + "," + y);
            }
          }
          runs.push({ mode, burst, rep, draws, pixels, calls, gaps });
        }
        modes.reverse();
      }
    }
    p.dispose();
    return runs;
  }, experiment);
  for (const row of results) console.log(JSON.stringify(row));
} finally {
  await browser.close();
}
