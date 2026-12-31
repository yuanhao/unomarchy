// Exercise the Linux course through the actual terminal, including failed
// attempts. Run with IMG=arch-next.erofs node test/linux-labs.test.mjs.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { launchBrowser } from "./browser.mjs";
import { lessons, nextLesson } from "../site/lessons.mjs";
import { verifyTask, validateChecks } from "../site/lab-checks.mjs";

const file = { kind: "file", path: "report.txt" };
for (const checks of [
  [], [null], [{ kind: "absent", path: "x" }], [file, file],
  [{ ...file, kind: "run" }], [{ ...file, command: "true" }],
  [{ ...file, content: "\0" }], [{ ...file, mode: "888" }],
  [file, { kind: "directory", path: "report.txt/inside" }],
  ...["", "..", ".profile", "/tmp/file", "../file", "a//b", "a/b/c/d/e", "a\n", "a b", "a|b"].map(path => [{ ...file, path }])
]) assert.throws(() => validateChecks(checks), TypeError);
const content = "$(echo literal) > file.txt\n";
await verifyTask({
  exec: async (binary, args) => {
    assert.equal(binary, "/usr/bin/bash");
    assert(!args[1].includes(content));
    assert(args.slice(3).includes(content));
    return { exitCode: 0 };
  }
}, { track: "community", checks: [{ ...file, content }] });
console.log("ok  the verifier rejects invalid checks and keeps file contents out of shell source");

// Test commands are reviewed here. Never execute commands copied from a
// contribution, even when running an automated test.
const actions = {
  linux: ["mkdir practice"],
  paths: ["mkdir studio", "cd studio", "mkdir drafts", "cd drafts", "pwd", "cd ..", "ls", "mkdir photos"],
  files: ["mkdir notes", "cd notes", "touch ideas.txt tasks.txt", "ls -l"],
  redirect: ["echo welcome > greeting.txt"],
  copy: ["echo agenda > template.txt", "mkdir drafts", "cp template.txt drafts/first.txt"],
  move: ["echo ready > draft.txt", "mkdir archive", "mv draft.txt archive/final.txt"],
  append: ["echo north > route.txt", "echo east >> route.txt"],
  search: ["printf 'ok start\\nerror disk\\nerror sync\\n' > jobs.log", "grep error jobs.log > errors.txt"],
  pipes: ["printf 'zoe\\nada\\nzoe\\n' > signups.txt", "sort signups.txt | uniq > guests.txt"],
  permissions: ["echo draft > journal.txt", "chmod 600 journal.txt"],
  challenge: ["echo map > packing.txt", "mkdir backup", "cp packing.txt backup/", "echo water >> packing.txt"],
  project: ["mkdir report", "cd report", "printf 'error sync\\nok start\\nerror disk\\nerror sync\\n' > events.log",
    "grep error events.log | sort | uniq > summary.txt",
    "printf 'ok sync\\nwarn quota\\nerror disk\\nerror disk\\n' > retry.log",
    "cp summary.txt remaining.txt", "chmod 640 summary.txt remaining.txt"]
};
const linux = lessons.filter(l => l.track === "linux");
assert.deepEqual(linux.map(l => l.slug), Object.keys(actions));

const port = process.env.PORT || "8956";
const image = process.env.IMG || "arch.erofs";
const origin = "http://127.0.0.1:" + port;
const server = spawn(process.execPath, [fileURLToPath(new URL("../serve.mjs", import.meta.url))], {
  env: { ...process.env, PORT: port, IMAGE: image }, stdio: ["ignore", "pipe", "inherit"]
});
let browser;
try {
  await new Promise((resolve, reject) => {
    server.stdout.once("data", resolve);
    server.once("error", reject);
    server.once("exit", code => reject(Error("Server stopped before listening: " + code)));
  });
  browser = await launchBrowser();
  const wide = {width: 1190, height: 720};
  const page = await browser.newPage({ viewport: wide, hasTouch: true });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("websocket", ws => errors.push(ws.url()));
  page.on("request", r => {
    const url = new URL(r.url());
    if (/^https?:$/.test(url.protocol) && url.origin !== origin) errors.push(url.origin);
    if (url.pathname.endsWith(".erofs") && url.pathname !== "/" + image) errors.push(url.pathname);
  });
  const press = async text => {
    for (const key of text) {
      const shifted = { ">": "Shift+Period", "|": "Shift+Backslash" };
      await page.keyboard.press(shifted[key] || key);
    }
    await page.keyboard.press("Enter");
  };
  const check = async () => {
    await page.click("#check");
    await page.waitForFunction(() => !document.getElementById("check").disabled);
    return page.isVisible("#continue");
  };
  const feedback = () => page.textContent("#answer");
  for (const task of linux) {
    const id = task.slug;
    await page.goto(origin + "/play/" + id + "?track=0&image=none.erofs&keep=1&relay=1");
    await page.waitForFunction(() => document.getElementById("waiting").hidden, null, {timeout: 180000});
    assert.equal(await page.textContent("#task"), task.title);
    assert.equal(await page.getAttribute("#guideLink", "href"), "/learn/" + id);
    assert.equal(await page.isVisible("#hint"), false);
    if (id === "project" || id === "challenge") {
      await page.setViewportSize({width: id === "project" ? 320 : 390, height: 760});
      assert.equal(await page.isVisible("#commands"), false);
      await page.click("#instructions > details > summary");
      assert(await page.isVisible("#hint"));
      await page.click("#solution summary");
      assert.equal(await page.locator("#commands li").count(), task.solution.length);
      assert(await page.evaluate(() => ["lessonBody","tutorial"].every(id => {
        const panel = document.getElementById(id);
        return panel.scrollWidth <= panel.clientWidth;
      })));
    }
    assert.equal(await check(), false, id + " passed an empty attempt");
    assert.match(await feedback(), /^Look for/);
    if (id === "linux") {
      await press("ln -s . practice");
      await page.waitForTimeout(300);
      assert.equal(await check(), false);
      assert.match(await feedback(), /link/);
      await press("mv practice alias");
    }
    if (id === "redirect") {
      await press("echo wrong > greeting.txt");
      await page.waitForTimeout(300);
      assert.equal(await check(), false);
      assert.match(await feedback(), /contents/);
    }
    if (id === "permissions") {
      await press("echo draft > journal.txt");
      await press("chmod 644 journal.txt");
      await page.waitForTimeout(300);
      assert.equal(await check(), false);
      assert.match(await feedback(), /permissions/);
    }
    for (const command of actions[id]) await press(command);
    if (id === "project") {
      await page.waitForTimeout(500);
      assert.equal(await check(),false,"Repeating the overnight result should fail after a retry");
      assert.match(await feedback(),/remaining.txt.*retry.log/);
      await press("grep error retry.log | sort -u > remaining.txt");
    }
    const deadline = Date.now() + 12000;
    while (!await check()) {
      if (Date.now() > deadline) assert.fail(id + " failed grading: " + await feedback());
      await page.waitForTimeout(200);
    }
    assert.equal(await page.getAttribute("#continue", "href"), "/play/" + nextLesson(id).slug);
    assert(await page.isVisible("#variation"));
    assert(await page.evaluate(async slug => (await import("/progress.mjs")).completedLessons().has(slug), id));
    await page.setViewportSize(wide);
    console.log("ok ", id, "checked a real Linux result and recorded browser progress");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server.kill();
}
