// Build only the educational homepage. Preview output must never be picked
// up by the production configuration, even after a failed release build.
import { build } from "esbuild";
import { readFile, mkdir, writeFile, copyFile, readdir, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { releasedCourse, verifyPublishedCourse } from "./catalog.mjs";
import { previews } from "./worker.mjs";
const file = path => new URL(path, import.meta.url);
const mode = process.argv[2] || "--local";
if (!["--local", "--live", "--published"].includes(mode) || process.argv.length > 3)
  throw Error("Use --local for preview, --live for a course release or --published for a homepage-only update");
const live = mode !== "--local";
const dir = file(live ? "build/release/" : "build/preview/");
const entry = new URL("worker.mjs",dir);
await rm(entry,{force:true});
async function get(path) {
  const res = await fetch("https://unomarchy.com" + path, {redirect:"error", signal:AbortSignal.timeout(20000)});
  if (!res.ok || !res.headers.get("content-type")?.startsWith("text/html")) throw Error("Page unavailable " + path);
  return res.text();
}
const expected = mode === "--published" ? null : releasedCourse(await readFile(file("../../site/learn.html"), "utf8"));
const settings = live ? await verifyPublishedCourse(get,expected) : expected;
const out = new URL("public/",dir);
await mkdir(out, { recursive:true });
const assets = ["learn.css","brand.svg","mono.woff2","practice.js",...previews.map(([slug])=>slug+".jpg")];
if ((await readdir(out)).some(name=>!assets.includes(name))) throw Error("Unexpected file in Learn's public folder");
await copyFile(file("learn.css"),new URL("learn.css",out));
await copyFile(file("brand.svg"),new URL("brand.svg",out));
await copyFile(file("../../site/assets/jetbrains-mono-latin.woff2"),new URL("mono.woff2",out));
for(const [slug] of previews)
  await copyFile(file("../../site/assets/themes/"+slug+".jpg"),new URL(slug+".jpg",out));
await build({ entryPoints:[fileURLToPath(file("practice.mjs"))], bundle:true, format:"esm",
  outfile:fileURLToPath(new URL("practice.js",out)), target:"es2022", minify:true });
if (!live) {
  const {compatibility_date, assets} = JSON.parse(await readFile(file("wrangler.jsonc"),"utf8"));
  await writeFile(new URL("wrangler.json",dir), JSON.stringify({
    name:"unomarchy-learn-preview", main:"./worker.mjs", compatibility_date,
    assets:{...assets,directory:"./public"}, workers_dev:false, preview_urls:false
  },null,2));
}
await writeFile(entry,`import { makeLearn } from "../../worker.mjs";\nexport default makeLearn(${JSON.stringify(settings)});\n`);
console.log("Prepared", settings.lessons.length, live ? "published" : "local", "Omarchy lessons.");
