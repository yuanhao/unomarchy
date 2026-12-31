// Content contributors need only Node and the checked-in theme list.
// Keep the full build and the course-only build on one renderer.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { coursePages, writeCatalog } from "./course-pages.mjs";
import { omarchyVersion, themes } from "../site/theme-list.mjs";
import { ORIGIN } from "./guide-layout.mjs";
import { validateLesson } from "./lesson-data.mjs";

const root = new URL("../", import.meta.url);
const file = path => new URL("site/" + path, root);
const check = process.argv[2] === "--check";
if (process.argv[2] === "--new") {
  const slug = process.argv[3];
  const sample = {
    slug, track:"community", title:"Make a reading list", minutes:3,
    goal:"Create a folder and save your first book title.",
    steps:["Run `mkdir reading` to create a folder.","Run `echo Frankenstein > reading/list.txt` and inspect the file with `cat reading/list.txt`."],
    result:"The list in `reading` contains one title.",
    hint:"Use `pwd` to make sure you are in your home directory.",
    variation:"Append a second book using `>>`. What happens if you use `>` instead?",
    checks:[{ kind:"file", path:"reading/list.txt", content:"Frankenstein\n" }]
  };
  if (!slug) throw Error("Provide a slug, e.g. npm run learn:new -- reading-list");
  validateLesson(sample,slug+".json");
  writeFileSync(new URL("lessons/"+slug+".json",root), JSON.stringify(sample,null,2)+"\n", {flag:"wx"});
  console.log(`Edit lessons/${slug}.json and run npm run learn:build after edits. Preview /learn/${slug} and /play/${slug}.`);
}
function emit(name, content) {
  if (!check) return writeFileSync(file(name),content);
  if (!existsSync(file(name)) || readFileSync(file(name),"utf8") !== content)
    throw Error("Stale site/" + name + ". Run npm run learn:build.");
}

const themeData = themes.map(({slug:t, name, mode}) => ({t, name, mode, img: "/assets/themes/" + t + ".jpg"}));
const { lessons, pages } = coursePages(themeData,omarchyVersion);
writeCatalog(lessons,check);
for (const [path,html] of pages) emit(path.slice(1)+".html",html);
const sitemap = readFileSync(file("sitemap.xml"),"utf8");
const urls = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]);
const start = urls.indexOf(ORIGIN+"/learn"), end = urls.indexOf(ORIGIN+"/explore");
if (start < 0 || end <= start || urls.slice(start+1,end).some(url=>!url.startsWith(ORIGIN+"/learn/")))
  throw Error("Unexpected sitemap order. Run the full page build.");
urls.splice(start,end-start+1,...[...pages.keys()].map(path=>ORIGIN+path));
emit("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(url=>`  <url><loc>${url}</loc></url>`).join("\n")}
</urlset>
`);
console.log(`${check ? "Verified" : "Built"} ${lessons.length} lessons, the course index, Explore and the sitemap.`);
