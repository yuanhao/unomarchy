const root = "https://learn.unomarchy.com/";
const main = "https://unomarchy.com";
export const previews = [
  ["tokyo-night","Tokyo Night"], ["gruvbox","Gruvbox"], ["catppuccin-latte","Latte"]
];
const assets = new Set(["/brand.svg","/mono.woff2","/learn.css","/practice.js",...previews.map(([slug])=>"/"+slug+".jpg")]);
// Keep existing inbound links independent of the current course. The primary
// site handles their destinations. These never enter the catalog or analytics.
const previous = new Set(["linux","paths","files","redirect","copy","move","append","search","pipes","permissions","challenge","project","vim","python","git"]);
const escape = s => s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const title = "Unomarchy Learn · Learn Omarchy in your browser";
const description = "Practice Omarchy shortcuts in eight free desktop lessons. Tile windows, switch workspaces and change themes in your browser. No installation or account required.";
const policy = [
  "default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self'", "font-src 'self'",
  "connect-src https://us.i.posthog.com", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'none'"
].join("; ");

function page({lessons}, link) {
  const minutes = lessons.reduce((sum,l)=>sum+l.minutes,0);
  const items = lessons.map(({id,name,minutes},i)=>`<li><a href="${link("/learn/"+id)}"><span class="index">${String(i+1).padStart(2,"0")}</span><strong>${escape(name)}</strong><small>${minutes} min</small><span aria-hidden="true">→</span></a></li>`);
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
<nav aria-label="Main"><a href="${link("/keybindings")}">Shortcuts</a><a href="${link("/")}">Unomarchy ↗</a></nav></header>
<main>
<section class="hero" aria-labelledby="headline">
<div>
<p class="label"><i></i> Free course · ${lessons.length} lessons · ~${minutes} min</p>
<h1 id="headline">Learn Omarchy<br><em>by doing.</em></h1>
<p class="intro">Tile windows, switch workspaces and try a new theme. Practice in your browser without installing anything.</p>
<p class="keys">For Super, press <kbd>Alt</kbd> or <kbd>Option</kbd> on a Mac.</p>
</div>
<figure>
<img id="theme-preview" src="/tokyo-night.jpg" width="1280" height="720" alt="Four tiled windows on the Omarchy desktop with the Tokyo Night theme">
<figcaption>
<span id="caption">Theme preview</span>
<div id="previews" role="group" aria-labelledby="caption" hidden>
${previews.map(([slug,name],i)=>`<button type="button" aria-pressed="${i===0}" data-theme="${slug}">${name}</button>`).join("")}
</div>
<noscript>Tokyo Night</noscript>
</figcaption>
</figure>
</section>
<section id="lessons" aria-labelledby="pick">
<div class="line"><h2 id="pick">Choose a lesson</h2><a id="progress" href="${link("/learn")}">My progress ↗</a></div>
<ol id="desktop">${items.join("\n")}</ol>
<p class="detail">Each exercise opens a fresh desktop on unomarchy.com. The first launch downloads Linux. Your browser remembers completed lessons.</p>
</section>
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
      const redirect = location=>new Response(null,{status:302,headers:{...headers,location}});
      if (/^\/learn\/?$/.test(path)) return redirect(link("/learn"));
      if (/^\/create-lesson\/?$/.test(path)) return redirect(main+"/learn"+(off?"?track=0":""));
      const match = /^\/(?:learn\/|play\/)?([a-z0-9-]+)\/?$/.exec(path);
      if (match) {
        const to = (path.startsWith("/play/") ? "/play/" : "/learn/") + match[1];
        if (slugs.has(match[1])) return redirect(link(to));
        if (previous.has(match[1])) return redirect(main+to+(off?"?track=0":""));
      }
      return respond('<!doctype html><meta charset="utf-8"><title>Lesson unavailable</title><p>That lesson is unavailable. <a href="/'+(off?"?track=0":"")+'">Browse Unomarchy Learn</a></p>',"text/html",404);
    }
  };
}
