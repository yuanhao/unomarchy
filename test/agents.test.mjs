import test from "node:test";
import assert from "node:assert/strict";
import { agentFiles, agents } from "../tools/agent-files.mjs";

test("the mount exposes selected names only and supports bounded read-only ranges", async () => {
  const { fs, stats } = agentFiles([["codex", new Blob(["abcd"])]]);
  assert.deepEqual(fs.readdir("/"), [{ name: "codex", type: "file" }]);
  assert.equal(fs.getattr("/codex").size, 4);
  assert.equal(fs.getattr("/codex").mode, 0o555);
  for (const path of ["/pi", "/../codex", "/package.json", "/constructor"]) {
    assert.throws(() => fs.open(path), { code: "ENOENT" });
  }
  const file = fs.open("/codex");
  assert.equal(file.write, undefined);
  assert.deepEqual(await file.read(1, 8), Uint8Array.of(98, 99, 100));
  assert.equal((await file.read(4, 5)).length, 0);
  await assert.rejects(file.read(-1, 3));
  assert.deepEqual(stats, { bytes: 3, reads: 2 });
});

test("reject empty, duplicate, non-Blob and unlisted entries", () => {
  const entry = ["pi", new Blob()];
  for (const entries of [[], [entry, entry], [["pi", {}]], [["__proto__", new Blob()]]]) {
    assert.throws(() => agentFiles(entries));
  }
});

test("Pi gets local version metadata without mounting a host directory", async () => {
  const { fs } = agentFiles([["pi", new Blob()]]);
  const json = await fs.open("/package.json").read(0, 2048);
  assert.equal(JSON.parse(new TextDecoder().decode(json)).version, agents.pi[2]);
});

test("lab refuses incorrect files before mounting and never runs a selection", async () => {
  const elements = {};
  let mounts = 0;
  globalThis.document = {
    body: { append() {} },
    createElement(tag) { return elements[tag] = { style: {}, append() {} }; }
  };
  globalThis.window = { readyMs: 1, vm: { mount() { mounts++; } } };
  try {
    await import("../tools/agent-lab.mjs");
    await new Promise(resolve => setTimeout(resolve, 300));
    assert.equal(elements.button.disabled, false);
    elements.input.files = [new File(["bad"], "codex")];
    await elements.input.onchange();
    assert.match(elements.span.textContent, /Unexpected size/);
    assert.equal(mounts, 0);
    assert.equal(elements.button.disabled, false);
  } finally {
    delete globalThis.window;
    delete globalThis.document;
  }
});
