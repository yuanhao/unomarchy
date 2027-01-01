import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { releasedCourse, verifyPublishedCourse } from "../deploy/learn/catalog.mjs";
import { makeLearn } from "../deploy/learn/worker.mjs";
import { lessons } from "../site/lessons.mjs";

const origin = "https://learn.unomarchy.com";
const current = readFileSync(new URL("../site/learn.html",import.meta.url),"utf8");
const updated = releasedCourse(current);
const visit = (catalog, path, init) => makeLearn(catalog).fetch(new Request(origin+path,init),{});

test("landing presents exactly the eight desktop guides in course order",async()=>{
  const response = await visit(updated,"/?text=private#hidden");
  const html = await response.text();
  assert.equal(response.status,200);
  assert.equal(response.headers.get("referrer-policy"),"no-referrer");
  assert.equal(response.headers.get("cache-control"),"no-store");
  assert.match(html,/rel="canonical" href="https:\/\/learn\.unomarchy\.com\/"/);
  assert.doesNotMatch(html,/private|hidden-fragment|quiz|create-lesson|learn\/linux|iframe|\/labs/);
  const links = [...html.matchAll(/<li><a href="https:\/\/unomarchy.com\/learn\/([a-z0-9-]+)\?utm_source=learn"/g)];
  assert.equal(links.length,8);
  assert.deepEqual(links.map(m=>m[1]),lessons.map(l=>l.slug));
  assert.deepEqual(updated.lessons,lessons.map(l=>({id:l.slug,name:l.title,minutes:l.minutes})));
  for(const {id} of updated.lessons) {
    for(const path of ["/"+id+"/","/learn/"+id,"/play/"+id]){
      const r = await visit(updated,path+"?image=private&wipe=1&relay=secret");
      assert.equal(r.status,302);
      assert.equal(r.headers.get("location"),"https://unomarchy.com/"+(path.startsWith("/play/")?"play/":"learn/")+id+"?utm_source=learn");
    }
  }
});

test("former short links reach the primary site without appearing in the course",async()=>{
  const previous = ["linux","paths","files","redirect","copy","move","append","search","pipes","permissions","challenge","project","vim","python","git"];
  const html=await (await visit(updated,"/")).text();
  for (const id of previous) {
    assert(!html.includes("/learn/"+id+"?"));
    for (const path of ["/"+id,"/learn/"+id+"/","/play/"+id]) {
      const expected="https://unomarchy.com/"+(path.startsWith("/play/")?"play/":"learn/")+id;
      for(const [suffix,query] of [["?command=private",""],["?token=private&track=0","?track=0"]]){
        const r=await visit(updated,path+suffix);
        assert.equal(r.status,302);
        assert.equal(r.headers.get("location"),expected+query);
      }
    }
  }
  assert.equal((await visit(updated,"/create-lesson/?draft=private")).headers.get("location"),"https://unomarchy.com/learn");
});

test("opt-out survives branded links and short routes without transferring identifiers",async()=>{
  for(const [suffix,headers] of [["?track=0&note=private",{}],["?track=1&track=0",{}],["",{"Sec-GPC":"1"}]]){
    const html=await (await visit(updated,"/"+suffix,{headers})).text();
    for(const [,url] of html.matchAll(/<a [^>]*href="(https:[^"]+)"/g)) {
      assert.equal(new URL(url).origin,"https://unomarchy.com");
      assert.equal(new URL(url).search,"?track=0");
    }
    for (const slug of ["omarchy","linux"]) {
      const r=await visit(updated,"/"+slug+suffix,{headers});
      assert.equal(r.headers.get("location"),"https://unomarchy.com/learn/"+slug+"?track=0");
    }
  }
  assert.equal((await visit(updated,"/",{method:"POST"})).status,405);
  assert.equal(await (await visit(updated,"/",{method:"HEAD"})).text(),"");
  for (const path of ["/unknown_id","/config.js","/lesson/missing","/play/__proto__","/learn/unknown_id","//other.test","/secret.txt","/labs","/private.jpg"])
    assert.equal((await visit(updated,path)).status,404);
});

test("catalog rejects mismatches, old courses and duplicates and escapes titles",async()=>{
  const url = "https://unomarchy.com/learn/hyprland";
  for (const name of ["linux","omarchy","learn","create-lesson","../../host","foo?command=x","x/y","file.txt","a#foo","-a","a--b"]) {
    assert.throws(()=>releasedCourse(current.replace(url,"https://unomarchy.com/learn/"+name)),/Invalid/);
  }
  assert.throws(()=>releasedCourse(current.replaceAll("https://unomarchy.com/learn/","https://other.invalid/")));
  assert.throws(()=>releasedCourse(current.replace('data-lesson="omarchy"','data-lesson="mistyped"')));
  assert.throws(()=>releasedCourse(current.replace('id="omarchy"','id="linux"')));
  assert.throws(()=>releasedCourse(current+'<a data-lesson="linux" href="/learn/linux">Old course</a>'));
  const catalog=releasedCourse(current.replace('"name":"'+updated.lessons[0].name+'"','"name":"<img src=x>"'));
  const html=await (await visit(catalog,"/")).text();
  assert.match(html,/&lt;img src=x&gt;/);
  assert.doesNotMatch(html,/<img src=x>/);
});

test("the release check verifies every guide, runtime and card against this checkout",async()=>{
  const { pageFor } = await import("../site/routes.mjs");
  const fetchPage = path => readFileSync(new URL("../site"+pageFor(path),import.meta.url),"utf8");
  assert.deepEqual(await verifyPublishedCourse(fetchPage,updated),updated);
  const old = current.replace('"itemListElement":[{"@type":"ListItem","position":1,"name":"'+updated.lessons[0].name+'"',
    '"itemListElement":[{"@type":"ListItem","position":9,"name":"Moved"},{"@type":"ListItem","position":1,"name":"'+updated.lessons[0].name+'"');
  await assert.rejects(verifyPublishedCourse(()=>old,null),/eight Omarchy/);
  await assert.rejects(verifyPublishedCourse(fetchPage,{lessons:[]}),/differs/);
  for (const broken of ["/learn/arrange","/play/omarchy","/embed/learn/themes"]) {
    await assert.rejects(verifyPublishedCourse(path=>path===broken?current:fetchPage(path),updated),
      err=>err.message==="Unexpected page at "+broken);
  }
  const wrongExercise = path => fetchPage(path).replace('href="/play/omarchy"','href="/play/hyprland"');
  await assert.rejects(verifyPublishedCourse(wrongExercise,updated),/Unexpected page at \/learn\/omarchy/);
});
