// Check the public homepage without starting a guest or emitting analytics.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { releasedCourse } from "./catalog.mjs";

export async function verifyHomepage(get, course) {
  const page = await get("/?track=0");
  const html = await page.text();
  const base = "https://unomarchy.com";
  const guides = [...html.matchAll(/<li><a href="([^"]+)"/g)].map(m=>m[1]);
  if (!page.ok || guides.length !== course.lessons.length ||
      course.lessons.some(({id},i)=>guides[i] !== base+"/learn/"+id+"?track=0") ||
      !html.includes(base+"/learn?track=0#teach") || !html.includes(base+"/explore?track=0#contribute"))
    throw Error("The Learn homepage does not match the course and contribution links.");
  const redirect = await get("/workspaces?track=0");
  if (redirect.status !== 302 || redirect.headers.get("location") !== base+"/learn/workspaces?track=0")
    throw Error("The workspace link did not preserve the analytics opt-out.");
  for (const [path,type] of [["/learn.css",/^text\/css\b/],["/practice.js",/^(?:text|application)\/javascript\b/]]) {
    const response = await get(path);
    if (!response.ok || !type.test(response.headers.get("content-type")) || !(await response.text()).trim())
      throw Error("Missing Learn asset " + path);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const course = releasedCourse(await readFile(new URL("../../site/learn.html",import.meta.url),"utf8"));
  await verifyHomepage(path=>fetch("https://learn.unomarchy.com"+path,{
    redirect:"manual",signal:AbortSignal.timeout(20000)
  }),course);
  console.log("Verified the live Learn catalog, contribution links, opt-out and assets.");
}
