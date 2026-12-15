import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { execFileSync } from "node:child_process";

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

test("options clear instant scrolling when switching to saved storage",()=>{
  const html=readFileSync(new URL("../site/options.html",import.meta.url),"utf8");
  const script=html.split('track("$pageview");')[1].split("</script>")[0];
  const fields={};
  const document={createElement:()=>({}),getElementById:id=>fields[id]??={append(){},addEventListener(_,fn){this.update=fn}}};
  runInNewContext(script,{document,location:{origin:"http://localhost"}});
  assert.ok(fields.instant.disabled);
  fields.keep.value="0";
  fields.keep.update();
  assert.ok(!fields.instant.disabled);
  fields.instant.checked=true;
  fields.instant.update();
  assert.match(fields.go.href,/keep=0&scroll=instant/);
  fields.keep.value="";
  fields.keep.update();
  assert.ok(fields.instant.disabled&&!fields.instant.checked);
  assert.doesNotMatch(fields.go.href,/scroll=instant/);
});

test("the JS preset requires disposable storage and preserves Chromium flags",()=>{
  const page=readFileSync(new URL("../site/fast.mjs",import.meta.url),"utf8");
  const code=page.match(/const earlyJS = [^;]+;/)[0];
  const active=(query,keep=false)=>runInNewContext(code+"\nearlyJS",{q:new URLSearchParams(query),keep});
  assert.equal(active("keep=0&js=early"),true);
  assert.equal(active("keep=0&js=early",true),false);
  for(const query of ["","js=early","keep=1&js=early","keep=0","keep=0&js=--jitless"])
    assert.equal(active(query),false);
  const script=readFileSync(new URL("../site/guest-fast.sh",import.meta.url),"utf8");
  const block=script.match(/^if [^\n]*UNOMARCHY_EARLY_JS.*?^fi$/ms)[0];
  const home=mkdtempSync(join(tmpdir(),"uno-js-"));
  const file=join(home,".config","chromium-flags.conf");
  const run=value=>execFileSync("bash",["-c",block],{env:{HOME:home,PATH:"/usr/bin:/bin",UNOMARCHY_EARLY_JS:value}});
  try{
    mkdirSync(join(home,".config"));
    writeFileSync(file,"--disable-quic\n");
    run("0");assert.equal(readFileSync(file,"utf8"),"--disable-quic\n");
    run("1");run("1");
    assert.equal(readFileSync(file,"utf8"),'--disable-quic\n--js-flags="--always-sparkplug --invocation-count-for-turbofan=400 --invocation-count-for-maglev=100"\n');
    const custom="  --js-flags=--jitless\n";
    writeFileSync(file,custom);
    run("1");assert.equal(readFileSync(file,"utf8"),custom);
  }finally{rmSync(home,{recursive:true,force:true})}
});
