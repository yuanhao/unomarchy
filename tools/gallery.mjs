import { ORIGIN, esc, copy } from "./guide-layout.mjs";

export const listSchema = (items) => ({
  "@context": "https://schema.org", "@type": "ItemList",
  itemListElement: items.map(({title, path}, i) => ({ "@type": "ListItem", position: i + 1, name: title, url: ORIGIN + path })),
});

export function embed(path) {
  return `<details data-embed="${esc(path)}" hidden><summary>Embed on your site</summary>
<p>Readers can explore steps here and open a temporary session in a new tab. Compatible sites can run terminal apps inline.</p>
<label>HTML for your page<textarea readonly rows="5" spellcheck="false"></textarea></label>
<div class="actions"><button type="button" data-snippet>Copy HTML</button><button type="button" data-preview>Preview</button><small role="status"></small></div>
</details>`;
}

// ── Curated examples ─────────────────────────────────────────────────────────────────────────
// Paths are generated here from a small reviewed set. Copying any link starts
// the recipient in their own session. The guide contains no user upload form.
export function gallery(add, lessons, themeData, VERSION) {
const apps = [
  ["terminal", "Terminal", "Run Linux commands in a shell. Start with pwd to see where you are.", "new students teachers developers"],
  ["vim", "Vim", "Write a note in Vim. Press i to type, then Esc and :w to save it during this visit.", "students teachers developers"],
  ["python", "Python", "Experiment with a live Python prompt. Try sum(range(11)) and change the limit.", "students teachers developers"],
].map(([slug, title, goal, audience]) => ({ title, goal, audience, path: "/app/" + slug }));
const activities = lessons.map(({slug, title, goal, track}) => ({
  title, goal, audience: track === "omarchy" ? "new students teachers" + (slug === "themes" ? " themes" : "") : "students teachers developers",
  path: "/learn/" + slug, more: !["omarchy", "linux", "project"].includes(slug)
}));
const picks = ["gruvbox", "tokyo-night", "catppuccin-latte"];
const previews = [...themeData.filter(d => picks.includes(d.t)), ...themeData.filter(d => !picks.includes(d.t))]
  .map(({ t, name, img, mode }) => ({
    title: name, img, mode, path: "/try/" + t, detail: "/themes/" + t,
    audience: picks.includes(t) ? "new themes" : "themes", more: !picks.includes(t),
  }));
const filters = [["all", "Featured"], ["new", "New to Omarchy"], ["students", "Students"], ["developers", "Developers"], ["teachers", "Teachers"], ["themes", "Theme fans"]];
function collection(title, items, more, action) {
  return `<section data-collection>
<div class="group"><h2>${esc(title)}</h2>${more}</div>
<div class="shelf">${items.map(item => `<article data-for="${item.audience}"${item.more ? " data-extra hidden" : ""}>
${item.img ? `<a class="preview" href="${item.detail}"><img width="1280" height="720" loading="lazy" src="${item.img}" alt="Preview the ${esc(item.title)} palette"></a>` : ""}
<span class="credit">${item.mode ? `Omarchy / ${item.mode}` : item.path.startsWith("/app/") ? "Unomarchy / Linux app" : "Unomarchy / Lesson"}</span>
<h3><a href="${item.detail || item.path}">${esc(item.title)}</a></h3>
${item.goal ? `<p>${esc(item.goal)}</p>` : ""}
<div class="actions"><a href="${item.path}" aria-label="${action} · ${esc(item.title)}">${action} ❯</a>${copy(item.path)}</div>
${item.path.startsWith("/app/") ? embed(item.path) : ""}
</article>`).join("\n")}</div></section>`;
}
add("/explore", {
  title: "Explore Omarchy themes, Linux apps and interactive lessons · unomarchy",
  description: "Try a themed Omarchy desktop, run Vim or Python, or share a Linux exercise with a class. A curated collection of temporary browser sessions.",
  h1: "Explore Omarchy", wide: true,
  body: `<p class="lead">Try a theme, open a Linux app or share a lesson. Every example gives the next person a fresh start. Your files stay with you.</p>
<div class="filters" role="group" aria-label="Find examples" hidden>${filters.map(([id, label]) => `<button type="button" data-audience="${id}">${label}</button>`).join("")}<span role="status"></span></div>
${collection("Try a theme", previews, `<a href="/themes">All ${themeData.length} palettes →</a>`, "Try theme")}
${collection("Open one Linux app", apps, '<a href="/desktop">Open the desktop →</a>', "Open app")}
${collection("Practice a skill", activities, '<a href="/learn">Learning guide →</a>', "View lesson")}
<h2 id="contribute">Teach the next person</h2>
<p><a href="/create-lesson">Build and test a terminal lesson</a> in your browser. Have a shortcut or setup you want to share? <a href="https://github.com/yuanhao/unomarchy/issues/new?template=lesson.yml">Propose an example on GitHub</a>. Include the steps, the expected result and the credit you want displayed. Read the <a href="https://github.com/yuanhao/unomarchy/blob/main/docs/contributing-guides.md">contribution guide</a> for the review steps.</p>
<p class="dim">This starter collection comes from Unomarchy. Theme previews come from the Omarchy ${esc(VERSION)} package and belong to their creators. <a href="/themes">Browse the original palettes</a>.</p>`,
  jsonld: [listSchema([...previews.filter(p => !p.more), ...apps, ...activities])],
});
}
