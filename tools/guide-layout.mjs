export const ORIGIN = "https://unomarchy.com";
// ── Page frame ──────────────────────────────────────────────────────────────────────────────────
export const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const NAV = [["/explore", "Explore"], ["/learn", "Learn"], ["/themes", "Themes"], ["/keybindings", "Shortcuts"], ["/try-omarchy", "Ways to try"], ["/about", "About"], ["/desktop", "Start Omarchy ❯"]];
export const copy = (path, label = "Copy link") => `<button hidden type="button" aria-live="polite" data-copy="${esc(path)}">${esc(label)}</button>`;
export function page(path, { title, description, h1, body, wide = false, jsonld = [], image = "/assets/social-preview.png" }) {
  const url = ORIGIN + path;
  const learn = path === "/learn" || path.startsWith("/learn/");
  const brand = learn
    ? '<a href="https://learn.unomarchy.com/" rel="noreferrer"><span>un</span>omarchy Learn</a>'
    : '<a href="/"><span>un</span>omarchy</a>';
  const controls = learn || path === "/explore";
  const crumbs = path.split("/").filter(Boolean);
  const breadcrumb = { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "unomarchy", item: ORIGIN + "/" },
    ...crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 2, name: i === crumbs.length - 1 ? h1 : c, item: ORIGIN + "/" + crumbs.slice(0, i + 1).join("/") }))] };
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:type" content="article">
<meta property="og:image" content="${ORIGIN}${image}">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="/guide.css">${controls ? '\n<link rel="stylesheet" href="/learn.css">' : ""}
${[breadcrumb, ...jsonld].map((j) => `<script type="application/ld+json">${JSON.stringify(j).replaceAll("<", "\\u003c")}</script>`).join("\n")}
<body${wide ? ' class="wide"' : ""}>
<nav aria-label="Main">${brand}${NAV.map(([h, t]) => `<a href="${h}"${h === path || (learn && h === "/learn") ? ' aria-current="page"' : ""}>${learn && h === "/learn" ? "Lessons" : t}</a>`).join("")}</nav>
<main>
${learn ? "" : `<h1>${esc(h1)}</h1>`}
${body}
</main>
<footer class="dim"><p>unomarchy is an unofficial project, not affiliated with Omarchy, its author or 37signals. Omarchy is a project of David Heinemeier Hansson and 37signals. <a href="https://github.com/yuanhao/unomarchy">Source</a> · <a href="/about">What is inside, and your data</a></p></footer>
<script type="module" src="/guide.mjs"></script>${controls ? '\n<script type="module" src="/learn.mjs"></script>' : ""}
</body>
</html>
`;
}
