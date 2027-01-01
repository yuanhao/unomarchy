import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, mkdirSync, copyFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { releasedCourse } from "../deploy/learn/catalog.mjs";
import { lessons, lessonFor, nextLesson } from "../site/lessons.mjs";
import { readLessons, validateLesson, catalog } from "../tools/lesson-data.mjs";
import { pageFor } from "../site/routes.mjs";
import { telemetry } from "../site/metrics.mjs";

const { app, ...sample } = lessons[0];
test("course order and runtime bindings agree with every source file",()=>{
  assert.deepEqual(readLessons(),lessons);
  assert.deepEqual(lessons.map(l=>l.slug),[
    "omarchy","hyprland","workspaces","move-windows","fullscreen","floating","themes","arrange"
  ]);
  assert(lessons.every(l=>l.track==="omarchy" && l.app===null));
  assert.equal(lessonFor("constructor"),null);
  assert.equal(nextLesson("/missing"),null);
  lessons.forEach((l,i)=>{
    assert.equal(nextLesson(l.slug),lessons[i+1] ?? null);
    assert.equal(pageFor("/play/"+l.slug),"/fast.html");
    assert.equal(pageFor("/learn/"+l.slug),"/learn/"+l.slug+".html");
    assert.equal(pageFor("/embed/learn/"+l.slug),"/embed.html");
  });
  assert.equal(catalog(lessons),readFileSync(new URL("../site/lessons.mjs",import.meta.url),"utf8"));
});

test("lesson discovery rejects special URL characters and linked files", t=>{
  const dir = mkdtempSync(join(tmpdir(),"unomarchy-source-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const read = ()=>readLessons(pathToFileURL(dir + "/"));
  const file = join(dir,"wrong#name.json");
  writeFileSync(file,"{}");
  assert.throws(read,/regular lesson file/);
  rmSync(file);
  symlinkSync("absent",join(dir,"linked.json"));
  assert.throws(read,/regular lesson file/);
});

test("only reviewed Omarchy desktop activities can enter the course",()=>{
  assert.equal(validateLesson(sample,"omarchy.json").app,null);
  for (const patch of [
    {slug:"../escape"},{slug:"constructor"},{slug:"new"},{app:"python"},
    {steps:["Only one"]},{hint:"unclosed `"},{minutes:-1},{author:"<img>"},{script:"true"},{order:0},
    {track:"community"},{track:"extra"},{track:"linux"},{checks:[{kind:"directory",path:"practice"}]}
  ]) {
    const item = {...sample,...patch};
    assert.throws(()=>validateLesson(item,item.slug+".json"));
  }
  assert.throws(()=>validateLesson(sample,"other.json"));
});

test("preview, credit, catalog and sitemap work in a clean checkout without downloads", t=>{
  const dir = mkdtempSync(join(tmpdir(),"unomarchy-lesson-test-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  for (const piece of ["tools","lessons","site","site/learn"]) mkdirSync(join(dir,piece));
  const copy = name => copyFileSync(new URL("../"+name,import.meta.url),join(dir,name));
  for (const name of readdirSync(new URL("../lessons",import.meta.url))) if(name.endsWith(".json") && name !== sample.slug + ".json") copy("lessons/"+name);
  for (const name of ["build-lessons","course-pages","lesson-data","gallery","guide-layout","lesson-schema"])copy("tools/"+name+".mjs");
  for (const name of ["theme-list","desktop-lessons"])copy("site/"+name+".mjs");
  copy("site/sitemap.xml");
  const run = (...args) => spawnSync(process.execPath,["tools/build-lessons.mjs",...args],{cwd:dir,encoding:"utf8"});
  assert.notEqual(run().status,0,"missing activity");
  assert.notEqual(run("--new","write-note").status,0);
  const source = join(dir,"lessons",sample.slug+".json");
  const draft = {...sample,author:"author-1",title:'A </script><script>draft</script>',hint:'<b>hello</b>'};
  writeFileSync(source,JSON.stringify(draft));
  assert.notEqual(run("--check").status,0);
  assert.equal(run().status,0);
  assert.equal(run("--check").status,0);
  const guide=readFileSync(join(dir,"site/learn/"+sample.slug+".html"),"utf8");
  assert.doesNotMatch(guide,/<script>draft|<b>hello/);
  assert.match(guide,/@author-1/);
  assert.match(guide,/\/play\/omarchy/);
  assert.match(readFileSync(join(dir,"site/sitemap.xml"),"utf8"),/\/learn\/omarchy/);
  const expanded = releasedCourse(readFileSync(join(dir,"site/learn.html"),"utf8"));
  assert.deepEqual(expanded.lessons.map(l=>l.id),lessons.map(l=>l.slug));
  const lastGuide = readFileSync(join(dir,"site/learn/arrange.html"),"utf8");
  assert.doesNotMatch(lastGuide, /class="next"[^\n]*href="\/learn\//);
  const stale = join(dir,"site/learn/stale.html");
  writeFileSync(stale,"retired");
  assert.notEqual(run("--check").status,0);
  assert.equal(run().status,0);
  assert(!readdirSync(join(dir,"site/learn")).includes("stale.html"));
  writeFileSync(source,JSON.stringify({...draft,order:2}));
  assert.match(run().stderr,/unique, consecutive order/);
});

test("course, app and reviewed card events exclude arbitrary fields",()=>{
  for (const l of lessons) {
    const path = "/play/"+l.slug;
    const complete=telemetry("lesson_complete",path,{lesson:l.slug,body:"private"});
    assert.deepEqual(complete,{lesson:l.slug,section:l.track,surface:"exercise"});
    assert.equal(telemetry("$pageview","/embed/learn/"+l.slug),null);
    assert.deepEqual(telemetry("embed_launch","/embed/learn/"+l.slug,{mode:"tab",url:"external"}),{mode:"tab",target:"/learn/"+l.slug});
  }
  assert.equal(telemetry("embed_launch","/embed/app/other",{mode:"tab"}),null);
  assert.equal(telemetry("embed_complete","/embed/app/vim",{mode:"inline"}),null);
  assert.equal(telemetry("embed_ready","/embed/learn/omarchy",{mode:"tab"}),null);
  assert.equal(telemetry("embed_copy","/learn/themes",{path:"/learn/omarchy"}),null);
  assert.equal(telemetry("embed_copy","/explore",{path:"/app/../../other"}),null);
  assert.equal(telemetry("$pageview","/create-lesson",{slug:"personal",title:"secret"}),null);
});
