import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { cpuPreview, previewImage, webDigest } from "../tools/cpu-preview.mjs";

test("ordinary startup works without prepared kernels", () => {
  assert.equal(cpuPreview("missing", undefined), null);
  assert.throws(() => cpuPreview("missing", "../stock"), /Expected/);
});

test("serve the selected kernel on an isolated port and reject wrong bytes", t => {
  const root = mkdtempSync(join(tmpdir(), "unomarchy-preview-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const key = "12345678901234567890", dir = join(root, "vendor", "cpu-" + key);
  mkdirSync(dir, { recursive: true });
  const web = join(dir, "web");
  mkdirSync(web);
  writeFileSync(join(web, "web.mjs"), "host");
  assert.equal(previewImage(root, true), "arch.erofs");
  writeFileSync(join(root, "arch-next.erofs"), "");
  assert.equal(previewImage(root, true), "arch-next.erofs");
  assert.equal(previewImage(root, null), "arch.erofs");
  assert.equal(previewImage(root, true, "custom.erofs"), "custom.erofs");
  assert.throws(() => cpuPreview(root, "unarm"), /prepare:engines/);
  const pointer = join(root, "vendor/cpu-current");
  writeFileSync(pointer, key);
  const engines = {};
  for (const id of ["unarm", "stock"]) {
    writeFileSync(join(dir, id + ".wasm"), id);
    engines[id] = { id, bundle: createHash("sha256").update(id).digest("hex") };
  }
  writeFileSync(join(dir, "build.json"), JSON.stringify({ engines, web: webDigest(web) }));
  const a = cpuPreview(root, "unarm"), b = cpuPreview(root, "kwemu");
  assert.equal(a.kernel, join(dir, "unarm.wasm"));
  assert.equal(b.kernel, join(dir, "stock.wasm"));
  assert.equal(a.web, b.web);
  assert.notEqual(a.port, b.port);
  writeFileSync(b.kernel, "unarm");
  assert.throws(() => cpuPreview(root, "kwemu"), /changed/);
  writeFileSync(join(web, "web.mjs"), "changed");
  assert.throws(() => cpuPreview(root, "unarm"), /JS host changed/);
  writeFileSync(pointer, "../invalid");
  assert.throws(() => cpuPreview(root, "unarm"), /matching/);
});
