import { readdirSync, readFileSync, lstatSync } from "node:fs";
import { desktop, extras, tracks, validateLesson } from "../site/lesson-schema.mjs";
export { validateLesson };

export function readLessons(dir = new URL("../lessons/", import.meta.url)) {
  const lessons = readdirSync(dir).filter(name => name.endsWith(".json")).sort().map(name => {
    if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*\.json$/.test(name) || !lstatSync(new URL(name,dir)).isFile())
      throw Error("Expected a regular lesson file named <slug>.json, got " + name);
    try { return validateLesson(JSON.parse(readFileSync(new URL(name,dir),"utf8")), name); }
    catch (e) { throw Error(name + " — " + e.message); }
  });
  lessons.sort((a,b) => tracks.indexOf(a.track) - tracks.indexOf(b.track) || (a.order ?? 0) - (b.order ?? 0));
  for (const track of tracks.slice(0,3)) {
    const group = lessons.filter(l => l.track === track);
    group.forEach((l,i) => {
      if (l.order !== i + 1) throw Error(`${track} needs a unique, consecutive order starting at 1. Check ${l.slug}.`);
    });
  }
  for (const slug of [...desktop,...extras.keys(),"linux"]) {
    if (!lessons.some(l => l.slug === slug)) throw Error("Missing built-in lesson " + slug);
  }
  return lessons;
}

export function catalog(lessons) {
  const rows = lessons.map(l => "  " + JSON.stringify(l)).join(",\n");
  return `// Generated from lessons/*.json by npm run learn:build.
export const lessons = [
${rows}
];
const index = new Map(lessons.map((lesson, i) => [lesson.slug, i]));
export const lessonFor = slug => lessons[index.get(slug)] ?? null;
export function nextLesson(slug) {
  const i = index.get(slug);
  if (i === undefined || lessons[i].track === "community") return null;
  const next = lessons[i + 1];
  return next?.track === "community" ? null : next ?? null;
}
`;
}
