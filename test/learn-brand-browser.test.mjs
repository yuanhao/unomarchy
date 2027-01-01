// Run after node deploy/learn/build.mjs. Intercept both domains and the
// existing PostHog endpoint in memory. No traffic goes to the live site.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { launchBrowser } from "./browser.mjs";
const release = process.argv[2] === "--live";
const dir = new URL(release ? "../deploy/learn/build/release/" : "../deploy/learn/build/preview/",import.meta.url);
const {default:worker} = await import(new URL("worker.mjs",dir));
const origin = "https://learn.unomarchy.com", main = "https://unomarchy.com";
const hits = [], errors = [], links = [], assets=[];
const types = {jpg:"image/jpeg",js:"text/javascript",svg:"image/svg+xml",css:"text/css",woff2:"font/woff2"};
const env = {ASSETS: { async fetch(r) {
  const path = new URL(r.url).pathname;
  const bytes = await readFile(new URL("public"+path,dir));
  return new Response(bytes,{headers:{"content-type":types[path.split(".").pop()]}});
}}};
const browser=await launchBrowser();
try {
  const context=await browser.newContext({serviceWorkers:"block"});
  await context.route("**/*",async route=>{
    const req=route.request(), url = new URL(req.url());
    if (url.origin === "https://us.i.posthog.com") {
      assert.equal(req.headers().referer,undefined);
      if (req.method()==="POST") hits.push(req.postDataJSON());
      return route.fulfill({status:200,body:"{}",headers:{"access-control-allow-origin":origin,
        "access-control-allow-methods":"POST","access-control-allow-headers":"content-type"}});
    }
    if (url.origin===main) {
      links.push(req.url());
      return route.fulfill({status:200,body:"Reached the lesson"});
    }
    if (url.origin!==origin) {errors.push(url.origin); return route.abort();}
    assets.push(url.pathname);
    const r=await worker.fetch(new Request(url),env);
    return route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())});
  });
  const page=await context.newPage({viewport:{width:1360,height:940}});
  page.on("pageerror",error=>errors.push(error.message));
  const open = async suffix => {
    await page.goto(origin+"/"+suffix);
    await page.waitForSelector("#previews");
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForLoadState("networkidle");
  };
  await open("?src=PRIVATE_EXAMPLE#secret");
  assert.equal(hits.length,1);
  assert.equal(hits[0].event,"$pageview");
  assert.equal(hits[0].properties.$current_url,origin+"/");
  assert.equal(hits[0].properties.surface,"learn_home");
  assert.doesNotMatch(JSON.stringify(hits),/PRIVATE_EXAMPLE|secret/);
  const count=await page.locator("#lessons li").count();
  assert.equal(count,8);
  assert.deepEqual(links,[]);
  assert.deepEqual(assets.filter(p=>p.endsWith(".jpg")),["/tokyo-night.jpg"]);
  assert(!assets.some(p=>/\.erofs|\.pack|vendor/.test(p)));
  for(const width of [1360,1024,768,390,320]) {
    await page.setViewportSize({width,height:940});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),"Overflow at "+width);
    if(process.env.LEARN_SCREENSHOTS && [1360,390,320].includes(width))
      await page.screenshot({path:process.env.LEARN_SCREENSHOTS+"/learn-"+count+"-"+width+".png",fullPage:true});
  }
  // Writing a lesson goes to the same page as "My progress". Only the
  // progress link counts as a course open. Intercept navigation locally.
  const share = page.locator("#contribute a");
  assert.equal(await share.count(),2);
  assert.equal(await share.first().getAttribute("href"),main+"/learn?utm_source=learn#teach");
  assert.equal(await share.last().getAttribute("href"),main+"/explore?utm_source=learn#contribute");
  for (const a of await share.all()) {
    await a.evaluate(link=>link.addEventListener("click",event=>event.preventDefault(),{once:true}));
    await a.click();
  }
  const gruvbox=page.getByRole("button",{name:"Gruvbox"});
  await gruvbox.focus();
  await page.keyboard.press("Enter");
  await page.locator("#theme-preview").evaluate(img=>img.decode());
  assert.equal(await gruvbox.getAttribute("aria-pressed"),"true");
  assert.equal(await page.locator("#theme-preview").getAttribute("src"),"/gruvbox.jpg");
  await page.getByRole("button",{name:"Latte"}).click();
  await page.locator("#theme-preview").evaluate(img=>img.decode());
  assert.equal(await gruvbox.getAttribute("aria-pressed"),"false");
  assert.equal(await page.locator("#theme-preview").getAttribute("src"),"/catppuccin-latte.jpg");
  assert.equal(hits.length,1);
  const challenge=page.locator("#lessons li a").last();
  await challenge.focus();
  await page.keyboard.press("Enter");
  await page.waitForURL(main+"/learn/arrange?utm_source=learn");
  await page.waitForLoadState("networkidle");
  assert.deepEqual(links,[main+"/learn/arrange?utm_source=learn"]);
  assert.equal(hits.length,2);
  assert.equal(hits[1].event,"learn_open");
  assert.equal(hits[1].properties.target,"/learn/arrange");
  assert.equal(hits[0].distinct_id,hits[1].distinct_id);
  await open("?track=0&command=SECRET");
  await page.locator("#lessons li a").first().click();
  await page.waitForURL(main+"/learn/omarchy?track=0");
  assert.equal(hits.length,2);
  await page.addInitScript(()=>Object.defineProperty(navigator,"globalPrivacyControl",{value:true}));
  await open("");
  assert.equal(await page.locator("#progress").getAttribute("href"),main+"/learn?track=0");
  assert.equal(await share.first().getAttribute("href"),main+"/learn?track=0#teach");
  assert.equal(await share.last().getAttribute("href"),main+"/explore?track=0#contribute");
  assert.equal(hits.length,2);
  assert.deepEqual(errors,[]);
  console.log("Verified",count,"Omarchy lessons, desktop theme previews, layout, keyboard access, PostHog isolation and opt-outs.");
} finally { await browser.close(); }
