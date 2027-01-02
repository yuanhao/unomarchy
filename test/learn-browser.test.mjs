// Load the real pages on an intercepted origin. Capture every PostHog payload
// inside Chromium. This test never contacts production or starts the VM.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { launchBrowser } from "./browser.mjs";
import { lessons } from "../site/lessons.mjs";
import { pageFor } from "../site/routes.mjs";

const origin = "https://unomarchy.com";
const browser = await launchBrowser();
try {
  const context = await browser.newContext({serviceWorkers:"block"});
  const errors = [];
  await context.route("**/*", async route => {
    const url = new URL(route.request().url()), path = pageFor(url.pathname) || url.pathname;
    if (url.origin !== origin || !/^\/[\w./-]+$/.test(path) || path.includes("..")) {
      errors.push("external " + url.origin);
      return route.abort();
    }
    const script = body => route.fulfill({ contentType:"text/javascript", body });
    if (path === "/config.js") return script("");
    if (path === "/vendor/unkernel/web.mjs") return script(`
      export function createKernel(){ throw Error("Image unavailable"); }
      export function createAudioOut(){}
      export function domCodeToLinux(){}
    `);
    if (path === "/vendor/wland/client.mjs") return script("export function createStreamLink(){} export function createWland(){}");
    const type = path.split(".").at(-1);
    const contentType = {html:"text/html", css:"text/css", mjs:"text/javascript", jpg:"image/jpeg", woff2:"font/woff2"}[type] || "application/octet-stream";
    const body = await readFile(new URL("../site"+path,import.meta.url));
    return route.fulfill({contentType, body, headers:{
      "cross-origin-opener-policy":"same-origin", "cross-origin-embedder-policy":"require-corp"
    }});
  });
  const page = await context.newPage({viewport:{width:1280,height:840}});
  page.on("pageerror", e=>errors.push(e.message));
  await page.addInitScript(() => {
    window.requests = [];
    window.fetch = async (url, opts) => {
      if (String(url).startsWith("https://us.i.posthog.com/")) window.requests.push(JSON.parse(opts.body));
      return new Response();
    };
    Object.defineProperty(navigator,"clipboard",{value:{writeText:async text=>{window.clip=text;}}});
    window.swStats = { chunks:10, arrived:3 };
  });
  const visit = async path => {
    await page.goto(origin+path+"?utm_source=guide&text=PRIVATE_PAYLOAD#HIDDEN_FRAGMENT");
    const views = await page.evaluate(()=>window.requests.filter(r=>r.event==="$pageview"));
    assert.equal(views.length,1,path);
    assert.equal(views[0].properties.$current_url,origin+path);
    assert.doesNotMatch(JSON.stringify(views),/PRIVATE_PAYLOAD|HIDDEN_FRAGMENT|utm_source/);
    return views[0].properties;
  };
  const narrow = async width => {
    await page.setViewportSize({width,height:820});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),page.url()+" at "+width);
  };
  const screenshot = async file => {
    if (process.env.LEARN_SCREENSHOTS) await page.screenshot({path:process.env.LEARN_SCREENSHOTS+"/"+file+".png"});
  };
  const learnHome = "https://learn.unomarchy.com/";
  for (const path of ["/", "/learn", "/learn/omarchy"]) {
    await page.goto(origin+path+"?track=0&text=PRIVATE_PAYLOAD#HIDDEN_FRAGMENT");
    const brand = page.locator('a[href="' + learnHome + '"]');
    assert.equal(await brand.count(),1,path);
    assert(await brand.evaluate(a=>a.relList.contains("noreferrer")));
    assert.equal(await page.locator('a[href="/learn"]').count() >= 1,true,path);
    // Inspect the actual destination without making an external request.
    const dest = await brand.evaluate(a=>{
      a.addEventListener("click", event=>event.preventDefault(),{once:true});
      a.click();
      return a.href;
    });
    assert.equal(dest,learnHome+"?track=0");
    assert.equal(await page.evaluate(()=>window.requests.length),0);
  }
  await page.goto(origin+"/learn/omarchy?utm_source=learn&text=PRIVATE_PAYLOAD");
  const entry = await page.evaluate(()=>window.requests);
  assert.equal(entry.length,1);
  assert.equal(entry[0].properties.channel,"learn");
  assert.equal(entry[0].properties.$current_url,origin+"/learn/omarchy");
  assert.doesNotMatch(JSON.stringify(entry), /PRIVATE_PAYLOAD|utm_source/);
  console.log("ok  Learn home links, private opt-out handoff and aggregate course attribution");
  assert.equal((await visit("/learn")).surface,"course");
  const forms = "https://github.com/yuanhao/unomarchy/issues/new?template=";
  assert.equal(await page.locator("#teach .cta").getAttribute("href"),forms+"lesson.yml");
  assert.equal(await page.locator("#teach a[href='/explore#contribute']").count(),1);
  await screenshot("course");
  await narrow(320); await screenshot("mobile");
  assert.equal(await page.locator("[data-lesson]").count(),lessons.length);
  await page.goto(origin+"/explore?track=0#themes");
  const theme = page.locator("article").filter({has:page.locator('a[href="/hyprland/gruvbox"]')});
  assert.equal(await theme.locator('a[href="/try/gruvbox"]').count(),1);
  await theme.locator("[data-copy]").click();
  assert.equal(await page.evaluate(()=>window.clip),origin+"/hyprland/gruvbox?track=0");
  assert.equal(await page.evaluate(()=>window.requests.length),0);
  await page.goto(origin+"/themes/gruvbox?track=0");
  assert.equal(await page.locator("main .cta").getAttribute("href"),"/hyprland/gruvbox");
  await page.locator("[data-copy]").click();
  assert.equal(await page.evaluate(()=>window.clip),origin+"/hyprland/gruvbox?track=0");
  await page.goto(origin+"/explore?track=0#contribute");
  await narrow(320);
  assert.equal(await page.getByRole("link",{name:"Suggest a theme or app"}).getAttribute("href"),forms+"showcase.yml");
  assert.equal(await page.evaluate(()=>window.requests.length),0);
  for (const l of lessons) {
    const info = await visit("/learn/"+l.slug);
    assert.deepEqual([info.lesson,info.section,info.surface],[l.slug,l.track,"guide"]);
    await narrow(320);
    await page.click("[data-embed] summary");
    await page.click("[data-snippet]");
    const code = await page.evaluate(()=>window.clip);
    assert.ok(code.includes(origin+"/embed/learn/"+l.slug+'"'));
    assert.doesNotMatch(code,/PRIVATE_PAYLOAD|HIDDEN_FRAGMENT|utm_source/);
    assert.equal(await page.evaluate(()=>window.requests.filter(r=>r.event==="embed_copy").length),1);
    assert.equal(await page.locator("iframe").count(),0);
    await narrow(390);
    if (l.slug === "arrange") {
      await page.click("[data-preview]");
      const frame = page.frameLocator("[data-embed] iframe");
      await frame.locator("h1").waitFor();
      assert.equal(await frame.locator("h1").textContent(),l.title);
      await page.click("[data-preview]");
      assert.equal(await page.locator("iframe").count(),0);
      await page.click("[data-embed] summary");
      await narrow(1080);
      await screenshot("arrange");
    }
    const lab = await visit("/play/"+l.slug);
    assert.deepEqual([lab.lesson,lab.section,lab.surface],[l.slug,l.track,"exercise"]);
    const starts = await page.evaluate(()=>window.requests.filter(r=>r.event.endsWith("_start")));
    assert.equal(starts.length,1,l.slug);
    assert.equal(starts[0].event,l.app ? "app_start" : "desktop_start");
  }
  console.log("ok",lessons.length,"guide and exercise pairs, safe PostHog page views and embed copies");
  const themed = await visit("/hyprland/gruvbox");
  assert.equal(themed.$current_url,origin+"/hyprland/gruvbox");
  assert.equal(await page.evaluate(()=>window.requests.filter(r=>r.event==="desktop_start").length),1);
  assert(await page.locator("#settings").isHidden());
  for (const app of ["terminal","vim","python"]) assert.equal((await visit("/app/"+app)).app,app);
  await visit("/explore");
  assert.equal(await page.locator("[data-embed]").count(),3);
  await page.goto(origin+"/learn?track=0");
  assert.equal(await page.evaluate(()=>window.requests.length),0);
  await page.evaluate(async () => {
    localStorage.setItem("other","keep");
    const { markComplete } = await import("/progress.mjs");
    localStorage.setItem("unomarchy.learn.v1.vim","1");
    markComplete("omarchy");markComplete("git");markComplete("/missing");
    window.dispatchEvent(new Event("pageshow"));
  });
  assert.equal(await page.textContent("#score"),"1 of 8 complete");
  assert.match(await page.getAttribute("#resume","href"),/\/learn\/hyprland\?track=0$/);
  page.once("dialog", d=>d.dismiss());
  await page.click("#clear");
  assert.equal(await page.locator(".lesson-link.completed").count(),1);
  page.once("dialog", d=>d.accept());
  await page.click("#clear");
  assert.equal(await page.locator(".lesson-link.completed").count(),0);
  assert.equal(await page.evaluate(()=>localStorage.other),"keep");
  assert.equal(await page.evaluate(()=>localStorage.getItem("unomarchy.learn.v1.vim")),"1");
  assert.equal(await page.evaluate(()=>localStorage.getItem("unomarchy.learn.v1.git")),null);
  await page.click("#resume");
  await page.waitForURL(origin+"/learn/omarchy?track=0");
  await page.click("[data-embed] summary");
  assert.match(await page.inputValue("[data-embed] textarea"),/omarchy\?track=0/);
  assert.equal(await page.evaluate(()=>window.requests.length),0);
  await page.addInitScript(()=>Object.defineProperty(window,"localStorage",{get(){throw new Error("blocked");}}));
  await page.goto(origin+"/learn");
  assert.match(await page.innerText("#storage"),/blocked/);
  assert.equal(await page.evaluate(()=>window.requests.length),0);
  assert.deepEqual(errors,[]);
  console.log("ok  app views, opt-out, blocked storage, progress and reset isolation");
} finally { await browser.close(); }
