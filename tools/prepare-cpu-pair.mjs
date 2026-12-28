// Prepare an isolated A/B comparison using the same JS host and boot data.
// Run with Node 24 and a trusted local checkout of the unkernel fork.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { webDigest } from "./cpu-preview.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const upstream = "9778918b710f532ae86d45bea5eb0da45ffb9049";
const fork = "7995239ae592fb2a1149de5265f48acb9cf1ca1c";
const adapter = "35efca0490c69a5d6bb43a84eb7cb26c02843b36";
const [repo, raw, extra] = process.argv.slice(2);
if (!repo || !raw || extra) throw Error("Usage: node tools/prepare-cpu-pair.mjs UNKERNEL_FORK MATCHED_KERNELS");
const git = (...args) => execFileSync("git", ["-C", repo, "--no-replace-objects", ...args], { encoding: "utf8" }).trim();
const sha = data => createHash("sha256").update(data).digest("hex");
git("cat-file", "-e", fork + "^{commit}");
git("diff", "--exit-code", fork, "--", "js", "kernel/tools", "src", "include", "build.zig", "build.zig.zon");
git("diff", "--exit-code", upstream, fork, "--", "js", "src", "include", "build.zig", "build.zig.zon");
assert(readFileSync(join(repo, "kernel/tools/unarm.sh"), "utf8").includes("compiler=" + adapter));

const { bundle, kernelInfo, smpPairError } = await import(pathToFileURL(resolve(repo, "kernel/tools/bundle.mjs")));
const { smpKernelFromBundle } = await import(pathToFileURL(resolve(repo, "js/core/kpatch.ts")));
const installed = join(root, "node_modules/unkernel/dist");
// Carry the installed initramfs and empty disk forward, never an old CPU or SMP patch.
const source = new WebAssembly.Module(readFileSync(join(installed, "unkernel.wasm")));
function section(name) {
  const values = WebAssembly.Module.customSections(source, "unkernel." + name);
  assert.equal(values.length, 1, "Missing or duplicate " + name);
  return Buffer.from(values[0]);
}
const cmdline = section("cmdline").toString(), initrd = section("initrd"), datadisk = section("datadisk");
assert.equal(cmdline, "console=hvc0 rdinit=/init");
const manifest = new Map();
for (const line of readFileSync(join(raw, "SHA256SUMS"), "utf8").trim().split(/\r?\n/)) {
  const m = /^([a-f0-9]{64})  ((?:stock|unarm)\/(?:up|smp)\.wasm)$/.exec(line);
  assert(m && !manifest.has(m[2]), "Invalid kernel manifest");
  manifest.set(m[2], m[1]);
}
assert.equal(manifest.size, 4);
const buildIds = { stock: "a1ee0521e388", unarm: "088610a7bad2" };
const pairs = {};
for (const engine of ["stock", "unarm"]) {
  const read = variant => {
    const path = engine + "/" + variant + ".wasm";
    const bytes = readFileSync(join(raw, path));
    assert.equal(sha(bytes), manifest.get(path), "Digest mismatch for " + path);
    const info = kernelInfo(bytes);
    assert(info.abi === 9 && !info.memory64 && !!info.smp === (variant === "smp"), "Unexpected ABI or variant for " + path);
    return bytes;
  };
  const up = read("up"), smp = read("smp");
  assert.equal(smpPairError(up, smp), undefined);
  const banner = kernelInfo(up).banner;
  const id = /#([0-9a-f]{12}) /.exec(banner)?.[1];
  assert.equal(id, buildIds[engine], "Unexpected " + engine + " kernel build ID");
  pairs[engine] = { up, smp, id, banner };
}
const {stock, unarm} = pairs;
assert.notEqual(stock.id, unarm.id, "The CPUs must differ");
assert.equal(stock.banner.replace("#" + stock.id, "#"), unarm.banner.replace("#" + unarm.id, "#"), "Linux or toolchain mismatch");
assert(smpPairError(stock.up, unarm.smp) && smpPairError(unarm.up, stock.smp), "Unexpected mixed kernels");

const parent = join(root, "vendor");
mkdirSync(parent, { recursive: true });
const out = mkdtempSync(join(parent, ".cpu-"));
try {
  const info = { upstream, fork, adapter, cmdline, initrd: sha(initrd), datadisk: sha(datadisk), engines: {} };
  // Preserve relative imports and Worker URLs. The local server serves these
  // type-stripped modules as JavaScript. No network loader is involved.
  const web = join(out, "web");
  const files = git("ls-files", "-z", "--", "js/web.ts", "js/core", "js/web").split("\0");
  for (const name of files.filter(f => f.endsWith(".ts") && !f.endsWith(".d.ts"))) {
    const dest = join(web, name === "js/web.ts" ? "web.mjs" : relative("js", name));
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, stripTypeScriptTypes(readFileSync(join(repo, name), "utf8"), { mode: "strip" }));
  }
  for (const file of ["virgl.mjs", "virgl.wasm", "kwvk-naga.wasm"]) copyFileSync(join(installed, file), join(web, file));
  for (const [engine, { up, smp, id, banner }] of Object.entries(pairs)) {
    const options = { cmdline, datadisk, gzip: false };
    const { bytes, smpPatchBytes } = bundle(up, initrd, { ...options, smp });
    assert(smpPatchBytes > 0);
    const rebuilt = await smpKernelFromBundle(bytes);
    assert(rebuilt && Buffer.from(rebuilt).equals(bundle(smp, initrd, options).bytes), "SMP round trip failed");
    writeFileSync(join(out, engine + ".wasm"), bytes);
    info.engines[engine] = { id, banner, up: sha(up), smp: sha(smp), bundle: sha(bytes) };
    console.log(engine, id, sha(bytes));
  }
  info.web = webDigest(web);
  let key = sha(JSON.stringify(info)).slice(0, 20);
  writeFileSync(join(out, "build.json"), JSON.stringify(info, null, 2) + "\n");
  const current = join(parent, "cpu-" + key);
  if (existsSync(current)) {
    // Keep an active server's directory intact while repairing a damaged setup.
    try {
      assert.deepEqual(JSON.parse(readFileSync(join(current, "build.json"))), info);
      assert.equal(webDigest(join(current, "web")), info.web);
      for (const [engine, { bundle }] of Object.entries(info.engines)) {
        assert.equal(sha(readFileSync(join(current, engine + ".wasm"))), bundle);
      }
    } catch {
      key = randomBytes(10).toString("hex");
    }
  }
  const dest = join(parent, "cpu-" + key);
  if (!existsSync(dest)) renameSync(out, dest);
  writeFileSync(join(parent, ".cpu-current-" + key), key + "\n");
  renameSync(join(parent, ".cpu-current-" + key), join(parent, "cpu-current"));
  console.log("Prepared both engines. Run npm run unarm or npm run kwemu.");
} finally {
  rmSync(out, { recursive: true, force: true });
}
