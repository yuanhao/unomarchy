// Test the community lesson editor. IMG=arch-next.erofs node test/create-lesson.test.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { launchBrowser } from "./browser.mjs";
import { lessonFor } from "../site/lessons.mjs";
import { validateLesson } from "../site/lesson-schema.mjs";

const port = process.env.PORT || "8957", base = "http://127.0.0.1:" + port;
const server = spawn(process.execPath, [fileURLToPath(new URL("../serve.mjs", import.meta.url))], {
  env: { ...process.env, PORT: port, IMAGE: process.env.IMG || "arch.erofs" },
  stdio: ["ignore", "pipe", "inherit"]
});
let browser;
try {
  await new Promise((ok, no) => {
    server.stdout.once("data", ok);
    server.once("error", no);
    server.once("exit", () => no(Error("Preview failed to start")));
  });
  browser = await launchBrowser();
  const wide = { width: 1280, height: 800 };
  const page = await browser.newPage({ viewport: wide, hasTouch: true });
  const errors = [], requests = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("websocket", ws => errors.push(ws.url()));
  page.on("request", r => {
    const url = new URL(r.url());
    if (!/^https?:$/.test(url.protocol)) return;
    if (url.origin !== base || r.method() !== "GET" || url.href.includes("private-test")) errors.push(url.pathname);
    requests.push(url.pathname);
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {value: {
      writeText: async text => {
        if (window.deny) throw Error("Clipboard unavailable");
        window.copied = text;
      }
    }});
  });
  await page.goto(base + "/create-lesson?track=0");
  await page.waitForSelector("#editor");
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({width, height: wide.height});
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Overflow at " + width);
    const goal = await page.locator("#preview-goal").boundingBox();
    const steps = await page.locator("#instructions").boundingBox();
    assert(goal.y + goal.height <= steps.y, "Preview goal overlaps steps at " + width);
  }
  // Use the example from the public instructions. Imported material is text,
  // even when supplied as a fenced block. It is never executed on import.
  const agent = page.locator("#agent summary");
  await agent.click();
  const skillFile = await readFile(new URL("../site/skills/unomarchy-lesson/SKILL.md", import.meta.url), "utf8");
  const source = JSON.parse(skillFile.split("```json")[1].split("```")[0]);
  const unique = slug => {
    let candidate = slug;
    for (let n = 2; lessonFor(candidate); n++) candidate = slug + "-" + n;
    return candidate;
  };
  source.slug = unique(source.slug);
  const oldSlug = await page.inputValue("#slug");
  const load = async input => {
    await page.fill("#incoming", input);
    await page.click("#loadDraft");
  };
  await load("private-test");
  for (const patch of [{slug:"linux"}, {checks:[...source.checks,{kind:"directory",path:"other"}]},
      {checks:[{kind:"file",path:"unsafe", mode:"777"}]}, {script:"bad"}]) {
    await load(JSON.stringify({...source,...patch}));
    assert.equal(await page.inputValue("#slug"),oldSlug);
    assert(await page.textContent("#importStatus"));
  }
  await load("```json\n" + JSON.stringify(source) + "\n```");
  await page.click("#copy");
  assert.deepEqual(JSON.parse(await page.evaluate(()=>window.copied)),source);
  // Pasting the exact file text includes its final newline. The toggle
  // must still let the author require a file without a final newline.
  await page.fill("#content", "first\nsecond\n");
  await page.uncheck("#newline");
  await page.click("#copy");
  assert.equal(JSON.parse(await page.evaluate(()=>window.copied)).checks[0].content,"first\nsecond");
  await page.check("#newline");
  await page.click("#copy");
  assert.equal(JSON.parse(await page.evaluate(()=>window.copied)).checks[0].content,"first\nsecond\n");
  await page.fill("#title","private-test");
  page.once("dialog", dialog => dialog.dismiss());
  await load(JSON.stringify(source));
  assert.equal(await page.inputValue("#title"),"private-test");
  await page.click("#copySkill");
  await page.waitForFunction(()=>window.copied?.includes("name: unomarchy-lesson"));
  const prompt = await page.evaluate(()=>window.copied);
  assert(prompt.includes(skillFile));
  assert(!prompt.includes("private-test"));
  const [skill] = await Promise.all([page.waitForEvent("download"),page.click("#skill")]);
  assert.equal(skill.suggestedFilename(),"SKILL.md");
  assert.equal(await readFile(await skill.path(),"utf8"),skillFile);
  await page.evaluate(()=>{window.deny = true;});
  await page.click("#copySkill");
  await page.waitForSelector("#skillText");
  assert.equal(await page.inputValue("#skillText"),prompt);
  await page.setViewportSize({width:320,height:780});
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.reload();
  await page.waitForSelector("#editor");
  assert.equal(await page.inputValue("#slug"),oldSlug);
  assert.equal(await page.inputValue("#incoming"),"");
  console.log("ok  skill and prompt match, JSON round-trips, unsupported checks and declined imports preserve edits");
  const initialSlug = await page.inputValue("#slug");
  assert(await page.isEnabled("#start"));
  await page.fill("#slug", "linux");
  assert(await page.isDisabled("#start"));
  assert(await page.isDisabled("#download"));
  let draftSlug = "private-test";
  for (let n=2;lessonFor(draftSlug);n++) draftSlug = "private-test-" + n;
  await page.fill("#slug", draftSlug);
  await page.fill("#path", "../bad");
  assert(await page.isDisabled("#copy"));
  await page.fill("#path", "reading.txt");
  await page.fill("#author", "example");
  const title = '<img src="/private-test" onerror="alert(1)">';
  await page.fill("#title", title);
  assert.equal(await page.textContent("#heading"), title);
  assert.equal(await page.locator("#heading img").count(), 0);
  assert.equal(await page.getAttribute("#issue","href"), "https://github.com/yuanhao/unomarchy/issues/new?template=lesson.yml");
  await page.click("#copy");
  const example = JSON.parse(await page.evaluate(() => window.copied));
  validateLesson(example, draftSlug + ".json");
  assert.equal(example.track, "community");
  assert.equal(example.title, title);
  assert.equal(example.author, "example");
  assert.equal(example.app, undefined);
  assert.deepEqual(example.checks, [{ kind:"file", path:"reading.txt", content:"dune\n" }]);
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#download")]);
  assert.equal(download.suggestedFilename(), draftSlug + ".json");
  let text = "";
  for await (const chunk of await download.createReadStream()) text += chunk;
  assert.deepEqual(JSON.parse(text), example);
  await page.evaluate(() => { window.deny = true; });
  await page.selectOption("#kind", "directory");
  await page.click("#copy");
  const fallback = JSON.parse(await page.inputValue("#output"));
  assert.deepEqual(fallback.checks, [{kind:"directory", path:"reading.txt"}]);
  await page.selectOption("#kind", "file");
  assert(await page.isHidden("#manual"));
  assert(!requests.some(path => path.includes("/vendor/") || /\.(erofs|pack|wasm)$/.test(path)));
  assert.equal(page.url(), base + "/create-lesson?track=0");
  console.log("ok  inert draft, schema validation, phone widths, download and clipboard fallback, no automatic boot");

  await page.setViewportSize({width: 390, height: 790});
  await page.click("#start");
  await page.waitForSelector("#grade", {timeout: 150000});
  await page.locator("#surface canvas").first().tap();
  await page.waitForFunction(() => document.activeElement?.dataset.soft === "1");
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const check = async () => {
    await page.click("#grade");
    await page.waitForFunction(() => !document.getElementById("grade").disabled);
    return page.isVisible("#status.pass");
  };
  assert.equal(await check(), false);
  assert.match(await page.textContent("#status"), /Look for/);
  for (const c of "echo dune > reading.txt") await page.keyboard.press(c === ">" ? "Shift+Period" : c);
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector("#surface canvas"));
  const limit = Date.now() + 10000;
  while (!await check()) {
    if (Date.now() > limit) assert.fail(await page.textContent("#status"));
    await page.waitForTimeout(200);
  }
  await page.fill("#content", "different");
  assert(await page.isHidden("#status.pass"));
  assert.equal(await check(), false);
  assert.match(await page.textContent("#status"), /contents/);
  await page.click("#stop");
  assert(await page.isHidden("#terminal"));
  assert.equal(await page.inputValue("#slug"), draftSlug);
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), []);
  await page.reload();
  await page.waitForSelector("#editor");
  assert.equal(await page.inputValue("#slug"), initialSlug);
  assert.deepEqual(errors, []);
  console.log("ok  a typed Linux result passes, edits require a fresh check and reload discards the draft");
} finally {
  await browser?.close();
  server.kill();
}
