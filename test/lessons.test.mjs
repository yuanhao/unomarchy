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
import { verifyTask } from "../site/lab-checks.mjs";

const sample = {slug:"write-note",track:"community",title:"Write a note",goal:"Save one line.",
  steps:["Create a file.","Read it back."],result:"The note is there.",variation:"Add another line.",
  hint:"Try echo.",minutes:2,checks:[{kind:"file",path:"note.txt",content:"one\n"}]};
test("course order and runtime bindings agree with every source file",()=>{
  assert.deepEqual(readLessons(),lessons);
  const groups = ["omarchy","linux","extra"].map(track=>lessons.filter(l=>l.track===track));
  assert.deepEqual(groups.map(g=>g.length),[8,12,3]);
  const all = groups.flat();
  assert.equal(lessonFor("constructor"),null);
  assert.equal(nextLesson("/missing"),null);
  all.forEach((l,i)=>{
    assert.equal(nextLesson(l.slug),all[i+1] ?? null);
    assert.equal(pageFor("/play/"+l.slug),l.track==="omarchy"?"/fast.html":"/solo.html");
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

test("community lessons can describe outcomes without executable hooks",async()=>{
  assert.equal(validateLesson(sample,"write-note.json").app,"terminal");
  for (const patch of [
    {slug:"../escape"},{slug:"constructor"},{slug:"omarchy"},{app:"python"},
    {steps:["Only one"]},{hint:"unclosed `"},{minutes:-1},{author:"<img>"},{script:"true"},{order:2},
    {checks:[]},{checks:[{kind:"file",path:"../note"}]},{checks:[{kind:"directory",path:"practice",run:"echo"}]}
  ]) {
    const item = {...sample,...patch};
    assert.throws(()=>validateLesson(item,item.slug+".json"));
  }
  assert.throws(()=>validateLesson(sample,"other.json"));
  const value = "$(echo ignored) & dir";
  let calls = 0;
  const vm = {exec:async (file,args)=>{
    assert.equal(file,"/usr/bin/bash");
    assert(!args[1].includes(value));
    assert(args.slice(3).includes(value));
    calls++;
    return {exitCode:11};
  }};
  const result = await verifyTask(vm,{...sample,checks:[{kind:"file",path:"note.txt",content:value}]});
  assert.match(result,/contents/);
  assert.equal(calls,1);
});

test("scaffolding, preview, credit, catalog and sitemap work in a clean checkout without downloads", t=>{
  const dir = mkdtempSync(join(tmpdir(),"unomarchy-lesson-test-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  for (const piece of ["tools","lessons","site","site/learn"]) mkdirSync(join(dir,piece));
  const copy = name => copyFileSync(new URL("../"+name,import.meta.url),join(dir,name));
  for (const name of readdirSync(new URL("../lessons",import.meta.url))) if(name.endsWith(".json") && name !== sample.slug + ".json") copy("lessons/"+name);
  for (const name of ["build-lessons","course-pages","lesson-data","gallery","guide-layout"])copy("tools/"+name+".mjs");
  for (const name of ["lesson-schema","theme-list","desktop-lessons","lab-checks"])copy("site/"+name+".mjs");
  copy("site/sitemap.xml");
  const run = (...args) => spawnSync(process.execPath,["tools/build-lessons.mjs",...args],{cwd:dir,encoding:"utf8"});
  for (const slug of ["learn", "create-lesson"]) {
    assert.match(run("--new",slug).stderr,/reserved/);
    assert(!readdirSync(join(dir,"lessons")).includes(slug + ".json"));
  }
  const created = run("--new",sample.slug);
  assert.equal(created.status,0,created.stderr);
  assert.notEqual(run("--new",sample.slug).status,0);
  const source = join(dir,"lessons",sample.slug+".json");
  const draft = {...sample,author:"author-1",title:'A </script><script>draft</script>',hint:'<b>hello</b>'};
  writeFileSync(source,JSON.stringify(draft));
  assert.notEqual(run("--check").status,0);
  assert.equal(run().status,0);
  assert.equal(run("--check").status,0);
  const guide=readFileSync(join(dir,"site/learn/"+sample.slug+".html"),"utf8");
  assert.doesNotMatch(guide,/<script>draft|<b>hello/);
  assert.match(guide,/@author-1/);
  assert.match(guide,/\/play\/write-note/);
  assert.match(readFileSync(join(dir,"site/sitemap.xml"),"utf8"),/\/learn\/write-note/);
  const expanded = releasedCourse(readFileSync(join(dir,"site/learn.html"),"utf8"));
  assert.equal(expanded.lessons.find(l => l.id === sample.slug).section,"community");
  const lastBonus = lessons.filter(l => l.track === "extra").at(-1);
  const lastGuide = readFileSync(join(dir,"site/learn/"+lastBonus.slug+".html"),"utf8");
  assert.doesNotMatch(lastGuide, /class="next"[^\n]*href="\/learn\//);
  rmSync(source);
  assert.equal(run().status,0);
  assert(!readdirSync(join(dir,"site/learn")).includes(sample.slug+".html"));
  assert.doesNotMatch(readFileSync(join(dir,"site/sitemap.xml"),"utf8"),/write-note<\/loc>/);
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
  assert.equal(telemetry("embed_ready","/embed/learn/linux",{mode:"tab"}),null);
  assert.equal(telemetry("embed_copy","/learn/linux",{path:"/learn/vim"}),null);
  assert.equal(telemetry("embed_copy","/explore",{path:"/app/../../other"}),null);
  assert.deepEqual(telemetry("$pageview","/create-lesson",{slug:"personal",title:"secret"}),{});
});
