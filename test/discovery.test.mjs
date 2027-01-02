import test from "node:test";
import assert from "node:assert/strict";
import worker from "../deploy/worker.mjs";
import { experience, pageFor, desktopOptions } from "../site/routes.mjs";
import { lessons } from "../site/lessons.mjs";
import { themes } from "../site/theme-list.mjs";
import { completedAgain, telemetry } from "../site/metrics.mjs";
import { readFileSync, existsSync } from "node:fs";

const sent = [];
const env = { ASSETS: { async fetch(r) {
  const name = new URL(r.url).pathname;
  sent.push(name);
  return new Response(name, { status: existsSync(new URL("../site" + name, import.meta.url)) ? 200 : 404 });
} } };
const visit = path => worker.fetch(new Request("https://unomarchy.com" + path), env, {});
test("Worker resolves every guide, theme, app and exercise, with isolation and canonical metadata", async () => {
  const sitemap = readFileSync(new URL("../site/sitemap.xml", import.meta.url),"utf8");
  for (const [,url] of sitemap.matchAll(/<loc>(.*?)<\/loc>/g)) {
    const path = new URL(url).pathname;
    const r = await visit(path);
    assert.equal(r.status, 200, path);
    assert(!r.headers.has("x-robots-tag"));
  }
  assert.equal(new Set(themes.map(t => t.slug)).size, 24);
  for (const path of [
    ...themes.flatMap(t=>["/try/"+t.slug,"/hyprland/"+t.slug]), "/app/vim", "/app/python","/app/terminal",
    ...lessons.map(l=>"/play/"+l.slug)
  ]) {
    const r = await visit(path + "?keep=1&image=fake&relay=1&wipe=1");
    assert.equal(r.status,200);
    assert.equal(r.headers.get("cross-origin-embedder-policy"),"require-corp");
    assert.equal(r.headers.get("cross-origin-opener-policy"),"same-origin");
    assert.equal(r.headers.get("x-robots-tag"),"noindex");
    assert.equal(sent.at(-1), path.startsWith("/hyprland/") ? "/index.html" : experience(path).app ? "/solo.html" : "/fast.html");
    assert.equal(desktopOptions(experience(path), "?wipe=1").toString(), "keep=0&net=0&warm=0&super=alt");
  }
  for(const path of ["/learn/linux","/play/git","/embed/learn/project","/create-lesson","/skills/unomarchy-lesson/SKILL.md","/play/_anything","/app/bash","/try/not-a-theme","/hyprland/unknown","/hyprland/gruvbox/extra","/hyprland/__proto__","/play/__proto__","/learn/constructor","/app/VIM","/app/vim/other"]) {
    assert.equal(pageFor(path),null);
    assert.equal((await visit(path)).status,404);
  }
  assert.equal((await visit("/learn/themes.html?track=0")).headers.get("location"),"https://unomarchy.com/learn/themes?track=0");
  assert.equal((await visit("/?app=foot")).headers.get("location"),"https://unomarchy.com/desktop?app=foot");
  assert.equal(desktopOptions(null,"?app=foot").get("app"),"foot");
});

test("only known paths, task IDs and aggregates can reach analytics", () => {
  assert.deepEqual(telemetry("desktop_start","/desktop",{options:"secret",input:"secret"}),{});
  assert.equal(telemetry("unknown","/desktop"),null);
  assert.equal(telemetry("app_ready","/app/private"),null);
  assert.equal(telemetry("lesson_complete","/play/linux",{lesson:"vim"}),null);
  assert.deepEqual(telemetry("lesson_complete","/play/themes",{lesson:"themes",file:"secret",seconds:3.214}),{lesson:"themes",section:"omarchy",surface:"exercise",seconds:3.2});
  assert.deepEqual(telemetry("link_copy","/explore",{path:"/app/vim?secret=1"}),{});
  assert.deepEqual(telemetry("link_copy","/explore",{path:"/app/vim"}),{target:"/app/vim"});
});

test("same-day repeats and days outside 2–7 are excluded, one return per browser", () => {
  const d=86400000;
  for (const offset of [1,6,7]) {
    const store = new Map(), storage = { getItem:k=>store.get(k)??null, setItem:(k,v)=>store.set(k,v) };
    assert(!completedAgain(storage,d));
    assert(!completedAgain(storage,d+1));
    assert.equal(completedAgain(storage,d + offset*d),offset<=6);
    assert(!completedAgain(storage,d + offset*d + 1));
  }
});

test("the public app ships only Omarchy activities and standalone apps",()=>{
  const sitemap = readFileSync(new URL("../site/sitemap.xml", import.meta.url),"utf8");
  const retired = ["linux","paths","files","redirect","copy","move","append","search","pipes","permissions","challenge","project","vim","python","git"];
  for (const id of retired) {
    for(const prefix of ["/learn/","/play/","/embed/learn/"])assert.equal(pageFor(prefix+id),null);
    assert(!sitemap.includes("/learn/"+id+"</loc>"));
    assert(!existsSync(new URL("../site/learn/"+id+".html",import.meta.url)));
  }
  assert(!sitemap.includes("/create-lesson"));
  for (const name of ["create-lesson.html","create-lesson.mjs","create-lesson.css","lab-checks.mjs","skills/unomarchy-lesson/SKILL.md"]) {
    assert(!existsSync(new URL("../site/"+name,import.meta.url)));
  }
  for(const name of ["learn","explore","home"]) {
    const html = readFileSync(new URL("../site/"+name+".html",import.meta.url),"utf8");
    assert.doesNotMatch(html,/create-lesson|learn\/(linux|git|vim|python|project)"/);
  }
});
