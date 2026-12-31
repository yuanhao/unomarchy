// Run after node deploy/learn/build.mjs. Intercept both domains and the
// existing PostHog endpoint in memory. No traffic goes to the live site.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { launchBrowser } from "./browser.mjs";
const release = process.argv[2] === "--live";
const dir = new URL(release ? "../deploy/learn/build/release/" : "../deploy/learn/build/preview/",import.meta.url);
const {default:worker} = await import(new URL("worker.mjs",dir));
const origin = "https://learn.unomarchy.com", main = "https://unomarchy.com";
const hits = [], errors = [], links = [];
const types = {js:"text/javascript",svg:"image/svg+xml",css:"text/css",woff2:"font/woff2"};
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
    const r=await worker.fetch(new Request(url),env);
    return route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())});
  });
  const page=await context.newPage({viewport:{width:1360,height:940}});
  page.on("pageerror",error=>errors.push(error.message));
  const open = async suffix => {
    await page.goto(origin+"/"+suffix);
    await page.waitForSelector("#choices");
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForLoadState("networkidle");
  };
  await open("?src=PRIVATE_EXAMPLE#secret");
  assert.equal(hits.length,1);
  assert.equal(hits[0].event,"$pageview");
  assert.equal(hits[0].properties.$current_url,origin+"/");
  assert.equal(hits[0].properties.surface,"learn_home");
  assert.doesNotMatch(JSON.stringify(hits),/PRIVATE_EXAMPLE|secret/);
  const count=await page.locator(".tracks li").count();
  assert(count>=7);
  for(const width of [1360,1024,768,390,320]) {
    await page.setViewportSize({width,height:940});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),"Overflow at "+width);
    if(process.env.LEARN_SCREENSHOTS && [1360,390].includes(width))
      await page.screenshot({path:process.env.LEARN_SCREENSHOTS+"/learn-"+count+"-"+width+".png"});
  }
  await page.getByRole("button",{name:"ls",exact:true}).click();
  assert.match(await page.textContent("#answer"),/Try again/);
  for(const command of ["mkdir notes","cd notes","pwd"]) await page.getByRole("button",{name:command,exact:true}).click();
  assert.equal(await page.evaluate(()=>document.activeElement.id),"try");
  assert.equal(await page.textContent("#question"),"/home/student/notes");
  assert.equal(hits.length,1);
  await page.click("#try");
  await page.waitForURL(main+"/learn/linux?utm_source=learn");
  await page.waitForLoadState("networkidle");
  assert.deepEqual(links,[main+"/learn/linux?utm_source=learn"]);
  assert.equal(hits.length,2);
  assert.equal(hits[1].event,"learn_open");
  assert.equal(hits[1].properties.target,"/learn/linux");
  assert.equal(hits[0].distinct_id,hits[1].distinct_id);
  await open("?track=0&command=SECRET");
  await page.click(".primary");
  await page.waitForURL(main+"/learn/omarchy?track=0");
  assert.equal(hits.length,2);
  await page.addInitScript(()=>Object.defineProperty(navigator,"globalPrivacyControl",{value:true}));
  await open("");
  assert.equal(hits.length,2);
  assert.deepEqual(errors,[]);
  console.log("Verified",count,"lesson links, layout, keyboard focus, quiz, PostHog isolation and opt-outs.");
} finally { await browser.close(); }
