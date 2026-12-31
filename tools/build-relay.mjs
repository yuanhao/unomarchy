// Builds the relay as one file with its dependencies inside, not minified, so it can be read:
// what relay.sh downloads and runs. Run: node tools/build-relay.mjs [OUT]   (default: relay.bundle.mjs)
import { build } from "esbuild";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = fileURLToPath(new URL("..", import.meta.url)), out = resolve(process.argv[2] || ROOT + "relay.bundle.mjs");
// Keep module labels relative to the project even when dependencies live
// outside the checkout. The downloadable file must not contain local paths.
await build({ absWorkingDir: ROOT, preserveSymlinks: true,
  entryPoints: [ROOT + "relay/relay.mjs"], outfile: out, bundle: true, platform: "node", format: "esm", target: "node20", legalComments: "inline",
  banner: { js: '// unomarchy relay, built from relay/relay.mjs (https://github.com/yuanhao/unomarchy) with its dependencies inside.\nimport { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' } });
console.log("built", out);
