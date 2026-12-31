import { existsSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { readLessons, catalog } from "./lesson-data.mjs";
import { page, copy, esc } from "./guide-layout.mjs";
import { embed, gallery, listSchema } from "./gallery.mjs";

const site = new URL("../site/", import.meta.url);
const number = n => String(n).padStart(2, "0");
const titles = {omarchy:"Omarchy desktop", linux:"Linux terminal", extra:"Bonus labs", community:"Community labs"};
const core = l => l.track === "omarchy" || l.track === "linux";
const proposal = "https://github.com/yuanhao/unomarchy/issues/new?template=lesson.yml";

function inline(s, desktop = false) {
  return s.split("`").map((part,i) => {
    if (!(i % 2)) return esc(part);
    if (desktop && part.startsWith("Alt + ")) return part.split(" + ").map(key => `<kbd>${esc(key)}</kbd>`).join(" ");
    return `<code>${esc(part)}</code>`;
  }).join("");
}

function group(track, lessons) {
  const part = lessons.filter(l => l.track === track);
  if (!part.length) return "";
  const time = part.reduce((total, l) => total + l.minutes, 0);
  return `<section class="chapter" id="${track}">
<header><h2>${titles[track]}</h2><span>${part.length} ${part.length === 1 ? "lab" : "labs"} · ~${time} min</span></header>
<ol class="lessons">${part.map((l,i) => `<li><a class="lesson-link" data-lesson="${l.slug}" href="/learn/${l.slug}">
<span class="number">${number(i + 1)}</span><div><strong>${esc(l.title)}</strong><small>${inline(l.goal)}</small></div>
<span class="duration">${l.minutes} min</span></a></li>`).join("\n")}</ol></section>`;
}

function overview(lessons) {
  const course = lessons.filter(core);
  return {
    title: "Omarchy and Linux fundamentals · Unomarchy Learn",
    description: "Practice window tiling and Linux commands in your browser. Find failed backups from two logs, then try Vim, Python and Git. Free, with no signup.",
    h1: "Omarchy and Linux fundamentals", wide: true,
    body: `<section class="course-head">
<div><p class="eyebrow">Unomarchy Learn · Public beta</p>
<h1>Omarchy &amp; Linux<br>fundamentals</h1>
<p class="lead">Tile your first windows, learn the shell and find out which backups still fail after a retry. Run every exercise in your browser for free.</p>
<div class="actions"><a class="cta" id="resume" href="/learn/omarchy">Start the course →</a><a href="#linux">Skip to Linux ↓</a></div></div>
<aside aria-label="Course progress">
<div class="monitor" aria-hidden="true"><div class="titlebar">● <b>●</b> <i>●</i><span>~/practice</span></div>
<div class="prompt"><span>❯</span> sort names.txt | uniq<br>ada<br>zoe<br><span>❯</span> <b>▊</b></div></div>
<div class="progress-label"><strong id="score" aria-live="polite">${course.length} lessons</strong><button hidden id="clear" type="button">Reset progress</button></div>
<div id="marks" aria-hidden="true">${course.map(l => `<i data-mark="${l.slug}"></i>`).join("")}</div>
<small class="dim" id="storage">Each lab starts fresh. This browser can remember completed lessons.</small></aside>
</section>
<nav class="chapters" aria-label="Course sections">${Object.keys(titles).filter(t=>lessons.some(l=>l.track===t)).map(t=>`<a href="#${t}">${titles[t]}</a>`).join("")}<a href="#teach">For teachers</a><a href="/create-lesson">Create a lesson →</a></nav>
<div class="course-grid">
${group("omarchy", lessons)}
${group("linux", lessons)}
${group("extra", lessons)}
</div>
${group("community", lessons)}
<section id="teach"><h2>Teach from a link</h2>
<p>Choose a lesson and copy its link, or use <strong>Embed on your site</strong> to add a practice card to an article or class page. Each learner gets a fresh session. Ask them to change one input and explain what happened.</p>
<p><a href="/explore#teachers">Find a classroom example</a> · <a href="${proposal}">Suggest a lesson or correction</a> · <a href="/create-lesson">Write a lab</a></p></section>`,
    jsonld:[listSchema(lessons.map(l=>({title:l.title,path:"/learn/"+l.slug})))]
  };
}

function guide(l, next) {
  const {slug, title, track, minutes, author, goal, steps, result, hint, variation, solution} = l;
  const desktop = track === "omarchy";
  const path = "/learn/" + slug;
  const render = s => inline(s,desktop);
  return {
    title: title + " · Unomarchy Learn", h1: title,
    description: goal + " Follow the steps and check your work in a temporary Linux session.",
    body: `<div class="lesson-top"><a href="/learn#${track}">← ${titles[track]}</a><span>${core(l) ? "Lesson "+ number(l.order) + " · " : ""}~${minutes} min</span>
<span data-done="${slug}" hidden>✓ Completed here</span></div>
<h1>${esc(title)}</h1>
<p class="lead">${render(goal)}</p>
<div class="actions"><a class="cta" href="/play/${slug}">Start exercise →</a>${copy(path,"Copy lesson link")}</div>
<p class="dim">This temporary session starts fresh. Reloading or closing it discards your files. Your saved desktop stays separate.</p>
<h2>Try it</h2>
<ol class="practice">${steps.map(step=>`<li>${render(step)}</li>`).join("\n")}</ol>
${solution ? `<details class="help"><summary>Show the expected result</summary><p>${render(result)}</p></details>` : `<p class="note">${render(result)}</p>`}
${desktop ? '<p class="dim">Use Alt for Super, or Option on a Mac. On a touch screen use the Super button and tap the keys in sequence. The fast desktop draws the shell in the browser.</p>' : ''}
<details class="help"><summary>Show a hint</summary><p>${render(hint)}</p></details>
${solution ? `<details class="help"><summary>Show one solution</summary><ol>${solution.map(s=>`<li>${desktop ? render(s) : "<code>" + esc(s) + "</code>"}</li>`).join("")}</ol></details>` : ""}
<h2>Try a variation</h2><p>${render(variation)}</p>
${author ? `<p>Contributed by <a href="https://github.com/${author}" rel="author noreferrer">@${author}</a></p>` : ""}
${embed(path)}
<div class="next"><a href="/learn">← All lessons</a>${next ? `<a href="/learn/${next.slug}">${esc(next.title)} →</a>` : '<a href="/explore">Explore more →</a>'}</div>`
  };
}

export function coursePages(themeData, version) {
  const lessons = readLessons(), pages = new Map();
  const add = (path, data) => pages.set(path, page(path, data));
  add("/learn", overview(lessons));
  lessons.forEach((l,i) => add("/learn/" + l.slug, guide(l, lessons[i+1]?.track === "community" ? null : lessons[i+1])));
  gallery(add, lessons, themeData, version);
  return { lessons, pages };
}

export function writeCatalog(lessons, checkOnly = false) {
  const file = new URL("lessons.mjs",site);
  const code = catalog(lessons);
  if (checkOnly) {
    if (!existsSync(file) || readFileSync(file,"utf8") !== code) throw Error("Run npm run learn:build to refresh the lesson catalog.");
  } else writeFileSync(file,code);
  const names = new Set(lessons.map(l=>l.slug + ".html"));
  const dir = new URL("learn/",site);
  for (const name of readdirSync(dir)) {
    if (!/^[a-z0-9-]+\.html$/.test(name) || names.has(name)) continue;
    if (checkOnly) throw Error("Stale generated lesson " + name);
    unlinkSync(new URL(name,dir));
  }
}
