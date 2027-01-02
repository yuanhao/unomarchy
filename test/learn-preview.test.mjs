// Run after npm run learn:home. No image, browser or public site required.
import assert from "node:assert/strict";
import test from "node:test";
import { startLearn } from "../tools/serve-learn.mjs";

test("paired preview keeps course and return links on the assigned loopback ports",async t=>{
  const {url,close} = await startLearn({port:0,primaryPort:0});
  t.after(close);
  const get = async address => {
    const res = await fetch(address,{redirect:"error"});
    assert.equal(res.status,200);
    return res.text();
  };
  const home = await get(url);
  assert(home.includes('rel="canonical" href="https://learn.unomarchy.com/"'));
  const guide = home.match(/href="(http:\/\/127\.0\.0\.1:[1-9]\d*\/learn\/omarchy\?track=0)"/)?.[1];
  assert(guide);
  const main = new URL(guide).origin;
  assert.notEqual(new URL(guide).port,new URL(url).port);
  const back = url+"?track=0";
  for (const path of ["/learn/omarchy","/learn","/","/about"]) {
    const html = await get(main+path+"?track=0&utm_source=ignored");
    assert(html.includes('<a href="'+back+'" rel="noreferrer">'),path);
    assert(html.includes('rel="canonical" href="https://unomarchy.com'+path+'"'),path);
  }
  assert.equal(await get(back),home);
});
