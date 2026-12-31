// Build only the educational homepage. No desktop, disk image, guest
// executable, credentials, or development files are copied to the output.
import { build } from "esbuild";
import { readFile, mkdir, writeFile, copyFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { releasedCourse } from "./catalog.mjs";
const file = path => new URL(path, import.meta.url);
const mode = process.argv[2] || "--local";
if (!["--local", "--live"].includes(mode)) throw Error("Use --local for preview or --live to match the released catalog");
const canonical = "https://unomarchy.com/learn";
async function get(path, method = "GET") {
  const res = await fetch(path, {method, redirect:"error", signal:AbortSignal.timeout(20000)});
  if (!res.ok || !res.headers.get("content-type")?.startsWith("text/html")) throw Error("Guide unavailable " + path);
  return res.text();
}
const live = mode === "--live";
const html = live ? await get(canonical) : await readFile(file("../../site/learn.html"), "utf8");
const {lessons, editor} = releasedCourse(html);
if (live) {
  for (const {id} of lessons) await get(canonical + "/" + id,"HEAD");
  if (editor) await get("https://unomarchy.com/create-lesson","HEAD");
}
const out = file("build/public/");
await mkdir(out, { recursive:true });
const assets = ["learn.css","brand.svg","mono.woff2","practice.js"];
if ((await readdir(out)).some(name=>!assets.includes(name))) throw Error("Unexpected file in Learn's public folder");
await copyFile(file("learn.css"),new URL("learn.css",out));
await copyFile(file("brand.svg"),new URL("brand.svg",out));
await copyFile(file("../../site/assets/jetbrains-mono-latin.woff2"),new URL("mono.woff2",out));
await build({ entryPoints:[fileURLToPath(file("practice.mjs"))], bundle:true, format:"esm",
  outfile:fileURLToPath(new URL("practice.js",out)), target:"es2022", minify:true });
const settings = {lessons, editor};
await writeFile(file("build/worker.mjs"),`import { makeLearn } from "../worker.mjs";\nexport default makeLearn(${JSON.stringify(settings)});\n`);
console.log("Prepared", lessons.length, live ? "published" : "local", "lessons. Editor linked:", editor);
