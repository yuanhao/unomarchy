const root = "https://learn.unomarchy.com/";
const main = "https://unomarchy.com";
const assets = new Set(["/brand.svg","/mono.woff2","/learn.css","/practice.js"]);
const escape = s => s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const title = "Unomarchy Learn · Practice Linux in your browser";
const description = "Learn the Linux terminal, try Omarchy window tiling and practice with Vim, Python and Git. Free browser exercises with no installation or account.";
const paths = [
  ["desktop","Omarchy desktop","Manage windows and workspaces with the keyboard."],
  ["shell","Linux terminal","Work with files and folders from a shell prompt."],
  ["tools","Developer tools","Try a text editor, a Python prompt and a Git repository."],
  ["community","Community exercises","Try terminal tasks contributed by other learners."],
];
const policy = [
  "default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self'", "font-src 'self'",
  "connect-src https://us.i.posthog.com", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'none'"
].join("; ");
function page({lessons,editor}, link) {
  const section = ([id,name,goal]) => {
    const group = lessons.filter(l=>l.section === id);
    if (!group.length) return "";
    return `<article id="${id}">
<h3>${name}</h3>
<p>${goal}</p>
<ol>${group.map((l,i)=>`<li><a href="${link("/learn/"+l.id)}"><span>${String(i+1).padStart(2,"0")}</span>${escape(l.name)}<b aria-hidden="true">→</b></a></li>`).join("")}</ol>
</article>`;
  };
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<link rel="canonical" href="${root}">
<link rel="icon" href="/brand.svg">
<meta property="og:url" content="${root}">
<meta property="og:site_name" content="Unomarchy Learn">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:type" content="website">
<meta property="og:image" content="${main}/assets/social-preview.png">
<link rel="preload" href="/mono.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/learn.css">
<script type="module" src="/practice.js"></script>
</head>
<body id="top">
<a class="skip" href="#lessons">Skip to lessons</a>
<header><a class="brand" href="#top"><img src="/brand.svg" alt="" width="34" height="34">unomarchy <span>Learn</span></a>
<nav aria-label="Main"><a href="#lessons">Lessons</a><a href="#teach">For teachers</a><a href="${link("/")}">Unomarchy ↗</a></nav></header>
<main>
<section class="hero" aria-labelledby="headline">
<div><p class="label"><i></i> Free lessons · Public beta</p>
<h1 id="headline">Learn Linux<br><em>by doing.</em></h1>
<p class="intro">Open a terminal, tile your first windows and try real Linux tools in your browser. No setup or account needed.</p>
<div class="actions"><a class="primary" href="${link("/learn/omarchy")}">Start with Omarchy <b aria-hidden="true">→</b></a><a href="${link("/learn/linux")}">Start with Linux</a></div>
</div>
<aside aria-labelledby="quick">
<div class="bar"><span id="quick">Quick practice</span><span id="count">1 / 3</span></div>
<div class="terminal">
<div class="example" aria-hidden="true"><span>student</span> <b id="folder">~</b> $ <i></i></div>
<h2 id="question" tabindex="-1">Which command creates a folder called <code>notes</code>?</h2>
<div id="choices" role="group" aria-labelledby="question" hidden>
<button type="button">cd notes</button><button type="button">mkdir notes</button><button type="button">ls</button>
</div>
<p role="status" id="answer">A short quiz. No Linux download here.</p>
<a id="try" href="${link("/learn/linux")}" hidden>Try it in a real terminal →</a>
<noscript><p>Use <code>mkdir notes</code>, then <code>cd notes</code> and <code>pwd</code>. <a href="${link("/learn/linux")}">Open the exercise →</a></p></noscript>
</div></aside>
</section>
<section id="lessons" aria-labelledby="pick">
<p class="label">Course library</p>
<div class="line"><h2 id="pick">Choose a lesson</h2><a href="${link("/learn")}">Full course ↗</a></div>
<div class="tracks">${paths.map(section).join("\n")}</div>
<p class="detail">Each exercise opens a fresh session on unomarchy.com. The first exercise downloads Linux. Reloading or closing a session discards its files.</p>
</section>
<section id="teach"><p class="label">For teachers</p>
<h2>Give everyone the same starting point.</h2>
<p>Share one lesson link with your class. Have students try it, change one input and explain the result to a partner.</p>
<div class="actions">${editor ? `<a class="primary" href="${link("/create-lesson")}">Create a lesson →</a>` : ""}<a href="${link("/explore")+"#teachers"}">Find classroom examples ↗</a></div></section>
</main>
<footer><span>Unomarchy Learn is an independent project. Unaffiliated with Omarchy or 37signals.</span><a href="${link("/about")}">About &amp; privacy ↗</a></footer>
</body></html>`;
}

export function makeLearn(config) {
  const slugs = new Set(config.lessons.map(l=>l.id));
  return {
    async fetch(request,env) {
      const url = new URL(request.url), path = url.pathname;
      if (!["GET","HEAD"].includes(request.method)) return new Response(null,{status:405,headers:{allow:"GET, HEAD"}});
      const headers = { "cache-control":"no-store", "referrer-policy":"no-referrer",
        "x-content-type-options":"nosniff", "content-security-policy":policy };
      const respond = (body,type,status=200) => new Response(request.method==="HEAD" ? null : body,
        {status, headers:{...headers,"content-type":type+"; charset=utf-8"}});
      if (assets.has(path)) return env.ASSETS.fetch(request);
      const off = url.searchParams.getAll("track").includes("0") || request.headers.get("sec-gpc")==="1";
      const link = path => main + path + (off ? "?track=0" : "?utm_source=learn");
      if (path === "/") return respond(page(config,link),"text/html");
      if (path === "/robots.txt") return respond("User-agent: *\nAllow: /\nSitemap: "+root+"sitemap.xml\n","text/plain");
      if (path === "/sitemap.xml") return respond(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${root}</loc></url></urlset>`,"application/xml");
      const match = /^\/(?:learn\/|play\/)?([a-z0-9-]+)\/?$/.exec(path);
      let destination;
      if (path === "/learn" || path === "/learn/") destination = "/learn";
      else if (config.editor && (path === "/create-lesson" || path === "/create-lesson/")) destination = "/create-lesson";
      else if (match && slugs.has(match[1])) destination = (path.startsWith("/play/") ? "/play/" : "/learn/") + match[1];
      if (destination) return new Response(null,{status:302,headers:{...headers,location:link(destination)}});
      return respond('<!doctype html><meta charset="utf-8"><title>Lesson unavailable</title><p>That lesson is unavailable. <a href="/'+(off?"?track=0":"")+'">Browse Unomarchy Learn</a></p>',"text/html",404);
    }
  };
}
