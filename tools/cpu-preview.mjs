// Only the two explicit local preview commands use the matched engines.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export function previewImage(root, preview, image) {
  return image || (preview && existsSync(join(root, "arch-next.erofs")) ? "arch-next.erofs" : "arch.erofs");
}

export function webDigest(dir) {
  const hash = createHash("sha256");
  for (const path of readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter(entry => entry.isFile()).map(entry => join(entry.parentPath, entry.name).slice(dir.length + 1)).sort()) {
    hash.update(path).update("\0").update(createHash("sha256").update(readFileSync(join(dir, path))).digest());
  }
  return hash.digest("hex");
}

export function cpuPreview(root, engine) {
  if (!engine) return null;
  if (engine !== "unarm" && engine !== "kwemu") throw Error("Expected unarm or kwemu");
  const pointer = join(root, "vendor/cpu-current");
  if (!existsSync(pointer)) throw Error("Run npm run prepare:engines first. See docs/unarm.md.");
  const key = readFileSync(pointer, "utf8").trim();
  if (!/^[a-f0-9]{20}$/.test(key)) throw Error("Prepare a matching kernel pair first");
  const dir = join(root, "vendor/cpu-" + key);
  const data = JSON.parse(readFileSync(join(dir, "build.json"), "utf8"));
  if (webDigest(join(dir, "web")) !== data.web) throw Error("The JS host changed. Prepare it again.");
  const type = engine === "kwemu" ? "stock" : "unarm";
  const { bundle, id } = data.engines[type];
  const kernel = join(dir, type + ".wasm");
  if (createHash("sha256").update(readFileSync(kernel)).digest("hex") !== bundle) {
    throw Error("The selected CPU bundle changed. Prepare it again.");
  }
  const label = type === "stock" ? "kwemu" : "UnARM";
  return { label, id, web: join(dir, "web"), kernel, port: type === "stock" ? 8792 : 8791 };
}
