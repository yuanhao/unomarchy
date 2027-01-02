import { existsSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { readLessons, catalog } from "./lesson-data.mjs";
import { page, copy, esc } from "./guide-layout.mjs";
import { embed, gallery, listSchema } from "./gallery.mjs";

const site = new URL("../site/", import.meta.url);
const number = n => String(n).padStart(2, "0");
const proposal = "https://github.com/yuanhao/unomarchy/issues/new?template=lesson.yml";

function inline(s) {
  return s.split("`").map((part,i) => {
    if (!(i % 2)) return esc(part);
    if (part.startsWith("Alt + ")) return part.split(" + ").map(key => `<kbd>${esc(key)}</kbd>`).join(" ");
    return `<code>${esc(part)}</code>`;
  }).join("");
}

function overview(lessons) {
  const time = lessons.reduce((total, l) => total + l.minutes, 0);
  return {
    title: "Learn the Omarchy desktop · Unomarchy Learn",
    description: "Practice Omarchy shortcuts in a browser desktop. Tile windows, move between workspaces and try a new theme. Free, with no signup.",
    h1: "Learn the Omarchy desktop", wide: true,
    body: `<section class="course-head">
<div><p class="eyebrow">Unomarchy Learn · Public beta</p>
<h1>Get comfortable<br>with Omarchy</h1>
<p class="lead">Open two terminals, move a window to another workspace and make the desktop your own. Practice each shortcut in your browser.</p>
<div class="actions"><a class="cta" id="resume" href="/learn/omarchy">Start the course →</a><a href="/keybindings">Shortcut reference ↗</a></div></div>
<aside aria-label="Course progress">
<div class="monitor" aria-hidden="true"><div class="titlebar">1 <b>2 3 4 5</b><span>Workspace 1</span></div>
<div class="tiles"><div>~/notes<br><span>❯</span> ▊</div><div>~/projects<br><span>❯</span></div></div></div>
<div class="progress-label"><strong id="score" aria-live="polite">${lessons.length} lessons</strong><button hidden id="clear" type="button">Reset progress</button></div>
<div id="marks" aria-hidden="true">${lessons.map(l => `<i data-mark="${l.slug}"></i>`).join("")}</div>
<small class="dim" id="storage">Every exercise starts fresh. This browser can remember completed lessons.</small></aside>
</section>
<section class="chapter" id="omarchy">
<header><h2>Omarchy desktop</h2><span>${lessons.length} lessons · ~${time} min</span></header>
<ol class="lessons">${lessons.map((l,i) => `<li><a class="lesson-link" data-lesson="${l.slug}" href="/learn/${l.slug}">
<span class="number">${number(i + 1)}</span><div><strong>${esc(l.title)}</strong><small>${inline(l.goal)}</small></div>
<span class="duration">${l.minutes} min</span></a></li>`).join("\n")}</ol></section>
<section id="teach"><h2>Teach your Omarchy workflow</h2>
<p>How do you arrange your editor and terminal when you start a project? Write down the shortcuts, the result someone should see and a hint for when they get stuck.</p>
<div class="actions"><a class="cta" href="${proposal}" rel="noreferrer">Propose a lesson on GitHub ↗</a><a href="https://github.com/yuanhao/unomarchy/blob/main/docs/contributing-guides.md" rel="noreferrer">Writing guide ↗</a></div>
<p class="dim">No code required. Include your GitHub handle if you’d like credit on the published lesson.</p>
<p>Teaching a class? <a href="/explore#teachers">Find examples to share or embed</a>. Built something for Omarchy? <a href="/explore#contribute">Share a theme or app</a>.</p></section>`,
    jsonld:[listSchema(lessons.map(l=>({title:l.title,path:"/learn/"+l.slug})))]
  };
}

function guide(l, next) {
  const {slug, title, track, minutes, author, goal, steps, result, hint, variation, solution} = l;
  const path = "/learn/" + slug;
  return {
    title: title + " · Unomarchy Learn", h1: title,
    description: goal + " Follow the steps and check your work in a temporary Omarchy desktop.",
    body: `<div class="lesson-top"><a href="/learn#${track}">← Omarchy desktop</a><span>Lesson ${number(l.order)} · ~${minutes} min</span>
<span data-done="${slug}" hidden>✓ Completed here</span></div>
<h1>${esc(title)}</h1>
<p class="lead">${inline(goal)}</p>
<div class="actions"><a class="cta" href="/play/${slug}">Start exercise →</a>${copy(path,"Copy lesson link")}</div>
<p class="dim">This temporary session starts fresh. Reloading or closing it discards your files. Your saved desktop stays separate.</p>
<h2>Try it</h2>
<ol class="practice">${steps.map(step=>`<li>${inline(step)}</li>`).join("\n")}</ol>
${solution ? `<details class="help"><summary>Show the expected result</summary><p>${inline(result)}</p></details>` : `<p class="note">${inline(result)}</p>`}
<p class="dim">Use Alt for Super, or Option on a Mac. On a touch screen use the Super button and tap the keys in sequence. The fast desktop draws the shell in the browser.</p>
<details class="help"><summary>Show a hint</summary><p>${inline(hint)}</p></details>
${solution ? `<details class="help"><summary>Show one solution</summary><ol>${solution.map(s=>`<li>${inline(s)}</li>`).join("")}</ol></details>` : ""}
<h2>Try a variation</h2><p>${inline(variation)}</p>
${author ? `<p>Contributed by <a href="https://github.com/${author}" rel="author noreferrer">@${author}</a></p>` : ""}
${embed(path)}${next ? "" : '<p>Have a challenge of your own? <a href="/learn#teach">Contribute the next Omarchy lesson →</a></p>'}
<div class="next"><a href="/learn">← All lessons</a>${next ? `<a href="/learn/${next.slug}">${esc(next.title)} →</a>` : '<a href="/explore">Explore more →</a>'}</div>`
  };
}

export function coursePages(themeData, version) {
  const lessons = readLessons(), pages = new Map();
  const add = (path, data) => pages.set(path, page(path, data));
  add("/learn", overview(lessons));
  lessons.forEach((l,i) => add("/learn/" + l.slug, guide(l, lessons[i+1])));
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
