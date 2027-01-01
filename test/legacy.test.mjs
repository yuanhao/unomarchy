import test from "node:test";
import assert from "node:assert/strict";
import {legacyTarget} from "../site/legacy.mjs";
import {pageFor} from "../site/routes.mjs";
import worker from "../deploy/worker.mjs";

test("former guides, exercise links and embedded lessons move without reader parameters",async()=>{
  const root="https://unomarchy.com", next="https://lessons.example";
  const ids="append challenge copy files git linux move paths permissions pipes project python redirect search vim".split(" ");
  for (const id of ids) for(const key of ["learn","play","embed/learn"]) {
    const path="/"+key+"/"+id;
    const url=new URL(root+path+"?token=private&track=0#secret");
    assert.equal(pageFor(path),null);
    const res=await worker.fetch(new Request(url),{LEGACY_COURSE_ORIGIN:next});
    assert.equal(res.status,302);
    assert.equal(res.headers.get("location"),next+path+"?track=0#");
    const fallback=legacyTarget(url);
    assert(pageFor(fallback.split("?")[0]));
    assert(fallback.endsWith("?track=0"));
  }
  assert.equal(legacyTarget(new URL(root+"/learn/omarchy"),next),null);
  assert.equal(legacyTarget(new URL(root+"/learn/unknown?target=https://example.com"),next),null);
  for(const bad of [root, "https://learn.unomarchy.com","http://example.org","https://example.org/folder"])
    assert.throws(()=>legacyTarget(new URL(root+"/play/project"),bad));
});
