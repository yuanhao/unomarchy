import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { execFileSync } from "node:child_process";

test("eager V8 is opt-in for explicitly disposable local guests only",()=>{
  const page=readFileSync(new URL("../site/fast.mjs",import.meta.url),"utf8");
  const code=page.match(/const eagerV8 = [^;]+;/)[0];
  const active=(query,hostname="127.0.0.1",keep=false)=>runInNewContext(code+"\neagerV8",
    {q:new URLSearchParams(query),location:{hostname},keep});
  for (const host of ["127.0.0.1","localhost"])
    assert.equal(active("keep=0&sparkplug=1",host),true);
  assert.equal(active("keep=0&sparkplug=1","unomarchy.com"),false);
  assert.equal(active("keep=0&sparkplug=1","localhost",true),false);
  for(const query of ["","sparkplug=1","keep=1&sparkplug=1","keep=0","keep=0&sparkplug=0"])
    assert.equal(active(query),false);
  assert.ok(page.includes('UNOMARCHY_EAGER_V8=${eagerV8 ? 1 : 0}'));
});

test("eager V8 trial leaves other flags intact without duplicating JS flags",()=>{
  const script=readFileSync(new URL("../site/guest-fast.sh",import.meta.url),"utf8");
  const block=script.match(/^if [^\n]*UNOMARCHY_EAGER_V8.*?^fi$/ms)[0];
  const home=mkdtempSync(join(tmpdir(),"uno-test-v8-"));
  const file=join(home,".config","chromium-flags.conf");
  const run=value=>execFileSync("bash",["-c",block],{env:{HOME:home,PATH:"/usr/bin:/bin",UNOMARCHY_EAGER_V8:value}});
  try {
    mkdirSync(join(home,".config"));
    writeFileSync(file,"--disable-quic\n");
    run("0");
    assert.equal(readFileSync(file,"utf8"),"--disable-quic\n");
    run("1");run("1");
    assert.equal(readFileSync(file,"utf8"),"--disable-quic\n--js-flags=--always-sparkplug\n");
    writeFileSync(file,"--js-flags=--max-opt=1\n");
    run("1");
    assert.equal(readFileSync(file,"utf8"),"--js-flags=--max-opt=1\n");
  } finally {rmSync(home,{recursive:true,force:true});}
});

test("instant scroll is disposable, idempotent and preserves explicit flags",()=>{
  const page=readFileSync(new URL("../site/fast.mjs",import.meta.url),"utf8");
  const code=page.match(/const instantScroll = [^;]+;/)[0];
  const active=(query,keep=false)=>runInNewContext(code+"\ninstantScroll",{q:new URLSearchParams(query),keep});
  assert.equal(active("keep=0&scroll=instant"),true);
  assert.equal(active("keep=0&scroll=instant",true),false);
  for(const query of ["","scroll=instant","keep=1&scroll=instant","keep=0","keep=0&scroll=auto"])
    assert.equal(active(query),false);
  const script=readFileSync(new URL("../site/guest-fast.sh",import.meta.url),"utf8");
  const block=script.match(/^if [^\n]*UNOMARCHY_INSTANT_SCROLL.*?^fi$/ms)[0];
  const home=mkdtempSync(join(tmpdir(),"uno-scroll-"));
  const file=join(home,".config","chromium-flags.conf");
  const run=value=>execFileSync("bash",["-c",block],{env:{HOME:home,PATH:"/usr/bin:/bin",UNOMARCHY_INSTANT_SCROLL:value}});
  try{
    mkdirSync(join(home,".config"));
    writeFileSync(file,"--disable-quic\n");
    run("0");assert.equal(readFileSync(file,"utf8"),"--disable-quic\n");
    run("1");run("1");
    assert.equal(readFileSync(file,"utf8"),"--disable-quic\n--disable-smooth-scrolling\n");
    writeFileSync(file,"--enable-smooth-scrolling\n");
    run("1");assert.equal(readFileSync(file,"utf8"),"--enable-smooth-scrolling\n");
  }finally{rmSync(home,{recursive:true,force:true})}
});
