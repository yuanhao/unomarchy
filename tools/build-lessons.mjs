// Content contributors need only Node and the checked-in theme list.
// Keep the full build and the course-only build on one renderer.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { coursePages, writeCatalog } from "./course-pages.mjs";
import { omarchyVersion, themes } from "../site/theme-list.mjs";
import { ORIGIN } from "./guide-layout.mjs";

const root = new URL("../", import.meta.url);
const file = path => new URL("site/" + path, root);
const check = process.argv[2] === "--check";
if (process.argv.length > (check ? 3 : 2)) throw Error("Use npm run learn:build or npm run learn:check.");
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
