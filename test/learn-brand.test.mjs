import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { releasedCourse, verifyPublishedCourse } from "../deploy/learn/catalog.mjs";
import { makeLearn } from "../deploy/learn/worker.mjs";
import { lessons } from "../site/lessons.mjs";

const origin = "https://learn.unomarchy.com";
const current = readFileSync(new URL("../site/learn.html",import.meta.url),"utf8");
const intro = ["omarchy","hyprland","themes","linux","vim","python","git"];
const snapshot = entries => '<script type="application/ld+json">' + JSON.stringify({
  "@type":"ItemList",itemListElement:entries.map(id=>({url:"https://unomarchy.com/learn/"+id,name:id}))
}) + '</script>';
const prior = releasedCourse(snapshot(intro));
const updated = releasedCourse(current);
const visit = (catalog, path, init) => makeLearn(catalog).fetch(new Request(origin+path,init),{});

test("landing follows released metadata and never invents an exercise",async()=>{
  for (const [catalog, ids] of [[prior,intro],[updated,lessons.map(l=>l.slug)]]) {
    const response = await visit(catalog,"/?text=private#hidden");
    const html = await response.text();
    assert.equal(response.status,200);
    assert.equal(response.headers.get("referrer-policy"),"no-referrer");
    assert.equal(response.headers.get("cache-control"),"no-store");
    assert.match(html,/rel="canonical" href="https:\/\/learn\.unomarchy\.com\/"/);
    assert.doesNotMatch(html,/private|hidden-fragment/);
    const links = [...html.matchAll(/<li><a href="https:\/\/unomarchy.com\/learn\/([a-z0-9-]+)\?utm_source=learn"/g)];
    assert.deepEqual(links.map(m=>m[1]).sort(),[...ids].sort());
    assert.equal(html.includes("/create-lesson"),catalog === updated);
    assert.equal((await visit(catalog,"/project")).status,catalog===updated?302:404);
    assert.equal((await visit(catalog,"/create-lesson")).status,catalog===updated?302:404);
    assert.equal((await visit(catalog,"/create-lesson/")).status,catalog===updated?302:404);
    for(const id of ids) {
      for(const path of ["/"+id+"/","/learn/"+id,"/play/"+id]){
        const r = await visit(catalog,path+"?image=private&wipe=1&relay=secret");
        assert.equal(r.status,302);
        assert.equal(r.headers.get("location"),"https://unomarchy.com/"+(path.startsWith("/play/")?"play/":"learn/")+id+"?utm_source=learn");
      }
    }
  }
});

test("opt-out survives branded links and short routes without transferring identifiers",async()=>{
  for(const [suffix,headers] of [["?track=0&note=private",{}],["?track=1&track=0",{}],["",{"Sec-GPC":"1"}]]){
    const html=await (await visit(updated,"/"+suffix,{headers})).text();
    for(const [,url] of html.matchAll(/<a [^>]*href="(https:[^"]+)"/g)) {
      assert.equal(new URL(url).origin,"https://unomarchy.com");
      assert.equal(new URL(url).search,"?track=0");
    }
    const r=await visit(updated,"/linux"+suffix,{headers});
    assert.equal(r.headers.get("location"),"https://unomarchy.com/learn/linux?track=0");
  }
  assert.equal((await visit(updated,"/",{method:"POST"})).status,405);
  assert.equal(await (await visit(updated,"/",{method:"HEAD"})).text(),"");
  for (const path of ["/unknown_id","/config.js","/lesson/missing","/play/__proto__","/learn/unknown_id","//other.test","/secret.txt"])
    assert.equal((await visit(updated,path)).status,404);
});

test("catalog rejects bad links and duplicate entries and escapes author text",async()=>{
  for (const name of ["linux","learn","create-lesson","../../host","foo?command=x","x/y","file.txt","a#foo","-a","a--b"]) {
    assert.throws(()=>releasedCourse(snapshot([...intro,name])),/Invalid or duplicate/);
  }
  assert.throws(()=>releasedCourse(current.replaceAll("https://unomarchy.com/learn/","https://other.invalid/")));
  const catalog=releasedCourse(snapshot(intro).replace('"name":"linux"','"name":"<img src=x>"'));
  const html=await (await visit(catalog,"/")).text();
  assert.match(html,/&lt;img src=x&gt;/);
  assert.doesNotMatch(html,/<img src=x>/);
});

test("the release check verifies every guide, runtime and editor against this checkout",async()=>{
  const { pageFor } = await import("../site/routes.mjs");
  const fetchPage = path => readFileSync(new URL("../site"+pageFor(path),import.meta.url),"utf8");
  assert.deepEqual(await verifyPublishedCourse(fetchPage,updated),updated);
  await assert.rejects(verifyPublishedCourse(()=>snapshot(intro),updated),/differs/);
  for (const broken of ["/learn/linux","/play/linux","/play/omarchy","/create-lesson","/embed/learn/project"]) {
    await assert.rejects(verifyPublishedCourse(path=>path===broken?current:fetchPage(path),updated),
      err=>err.message==="Unexpected page at "+broken);
  }
  const wrongExercise = path => fetchPage(path).replace('href="/play/linux"','href="/play/vim"');
  await assert.rejects(verifyPublishedCourse(wrongExercise,updated),/Unexpected page at \/learn\/linux/);
});

test("community lessons stay separate on the branded homepage",async()=>{
  const course = {...updated,lessons:[...updated.lessons,{section:"community",name:"Sample",id:"demo-example"}]};
  const html = await (await visit(course,"/")).text();
  const group = html.match(/<article id="community">([\s\S]*?)<\/article>/);
  assert.match(group[1], /\/learn\/demo-example\?/);
  assert.doesNotMatch(group[1], /\/learn\/linux\?/);
  assert.throws(()=>releasedCourse(current.replace('data-lesson="linux"','data-lesson="mistyped"')),/Missing chapter/);
});
