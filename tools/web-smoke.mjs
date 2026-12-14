// Run only in a fresh loopback test origin with tools/native-fixture.mjs.
const params = new URLSearchParams(location.search);
const mode = params.get("native");
if (location.hostname !== "127.0.0.1" || !["open","early"].includes(mode) ||
    ["keep","net","sw","warm","idle"].some(key=>params.get(key)!=="0"))
  throw Error("Use disposable Web smoke-test options");

const report = document.createElement("pre");
report.style.cssText="position:fixed;bottom:0;left:0;background:#111;color:white;z-index:99999999";
document.body.append(report);
const start = performance.now();
const time = ()=>Math.round(performance.now()-start);
const result = {mode};
const check = (condition,label)=>{ if (!condition) throw Error(label); };
async function wait(read) {
  while (time()<180000 && !window.bootErr) {
    const value=read();
    if (value) return value;
    await new Promise(resolve=>setTimeout(resolve,20));
  }
  throw Error(window.bootErr || "Timed out at "+report.textContent);
}
try {
  report.textContent="Waiting for Web";
  const tile=await wait(()=>document.querySelector(".native-web"));
  const get=selector=>tile.querySelector(selector);
  const input=get("input"), guest=get("footer button");
  result.inputMs=time();
  check(input===document.activeElement && input.clientWidth>0,"Address focus");
  check(guest.disabled===(mode==="early"),"Linux readiness");
  report.textContent="Waiting for fixture";
  input.value="http://127.0.0.1:19042/";
  get("form").requestSubmit();
  const frame=get("iframe");
  check(frame.credentialless && frame.sandbox.value==="allow-scripts","Frame policy");
  let loads=0;
  frame.onload=()=>loads++;
  await wait(()=>loads);
  result.frameEventMs=time();
  get('[aria-label="Add tab"]').click();
  input.value="unfinished";
  report.textContent="Waiting for Linux";
  await wait(()=>window.readyMs && !guest.disabled);
  result.readyMs=window.readyMs;
  check(input.value==="unfinished" && tile.isConnected,"Lost draft");
  get("nav button").click();
  check(input.value===frame.src && get("iframe")===frame && !frame.parentElement.hidden,"Lost tab");
  window.tiler.go(2);
  window.tiler.go(1);
  check(window.tiler.windows().some(w=>w.focused && w.appId==="unomarchy-web"),"Workspace focus");
  report.textContent="Checking terminal";
  window.detach("foot");
  await wait(()=>window.tiler.windows().some(w=>w.appId==="foot"));
  check(get("iframe")===frame && loads===1,"Unexpected remount");
  get('[aria-label="Close Unomarchy Web"]').click();
  await wait(()=>!tile.isConnected);
  check(window.tiler.windows().some(w=>w.appId==="foot" && w.focused),"Guest focus");
  result.status="passed";
} catch(error) { result.status="failed"; result.error=error.message; }
report.textContent=JSON.stringify(result);
