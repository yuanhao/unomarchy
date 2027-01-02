// Run with IMG=arch-next.erofs node test/hyprland-theme.test.mjs.
// Use ALL_THEMES=1 to boot every packaged theme. No saved desktop or relay.
import assert from "node:assert/strict";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { launchBrowser } from "./browser.mjs";
import { themes } from "../site/theme-list.mjs";

const port = process.env.PORT || "29673";
const base = "http://127.0.0.1:" + port;
const server = spawn(process.execPath, ["serve.mjs"], {
  cwd: new URL("../",import.meta.url), stdio:["ignore","pipe","inherit"],
  env: {...process.env,PORT:port,IMAGE:process.env.IMG || "arch.erofs"}
});
let browser;
try {
  await Promise.race([once(server.stdout,"data"),once(server,"exit").then(()=>{throw Error("Server failed to start");})]);
  browser = await launchBrowser();
  const context = await browser.newContext({ viewport:{width:1280,height:800}, serviceWorkers:"block" });
  const errors = [];
  await context.route("**/*",route=>{
    const url=new URL(route.request().url());
    if (url.origin === base && url.pathname !== "/geo") return route.continue();
    errors.push(url.origin);
    return route.abort();
  });
  const page=await context.newPage();
  page.on("pageerror",error=>errors.push(error.message));
  page.on("websocket",socket=>errors.push(socket.url()));
  await page.goto(base+"/explore?track=0#themes");
  await page.evaluate(async ()=>{
    localStorage.setItem("unomarchy.keep","1");
    localStorage.setItem("unomarchy.relay","/wisp/");
    const disk=await (await navigator.storage.getDirectory()).getDirectoryHandle("kwdisk",{create:true});
    await disk.getFileHandle("preserve",{create:true});
  });
  const selected = process.env.ALL_THEMES==="1" ? themes : themes.filter(t=>["gruvbox","vantablack","white"].includes(t.slug));
  assert(selected.length);
  for (const {slug,name} of selected) {
    const link = "/hyprland/"+slug;
    await page.goto(base+"/explore?track=0#themes");
    assert.equal(await page.locator('a[href="'+link+'"]').count(),1);
    await page.goto(base+link+"?keep=1&wipe=1&net=1&relay=/wisp/&image=missing.erofs&theme=other&track=0");
    await page.waitForFunction(()=>window.bootErr||window.readyMs,null,{timeout:240000});
    const {ready,err} = await page.evaluate(()=>({ready:window.readyMs,err:window.bootErr}));
    assert(!err,err);
    const sh=cmd=>page.evaluate(cmd=>window.sh(". ~/.desktop-env; "+cmd).then(s=>s.trim()),cmd);
    assert.equal(await sh("cat ~/.local/state/omarchy/current/theme.name"),slug);
    assert.match(await sh("pgrep -x Hyprland && pgrep -x quickshell && hyprctl layers | grep -o omarchy-bar"),/\d+\s+\d+\s+omarchy-bar/);
    assert.equal(await sh('test -s ~/.local/state/omarchy/current/theme/colors.toml && test -s ~/.local/state/omarchy/current/background && echo ready'),"ready");
    assert.equal(await page.getAttribute("#quick","href"),base+"/try/"+slug+"?track=0");
    assert.equal(await page.getAttribute("#back","href"),base+"/explore?track=0#themes");
    assert.equal(await sh("omarchy-shell shell desktopReady"),"true");
    assert.equal(await sh("omarchy-menu ping"),"ok");
    // Monochrome wallpapers such as Vantablack can have a solid top edge.
    await page.waitForFunction(()=>{
      const canvas=document.getElementById("screen");
      return [0,canvas.height/2,canvas.height-32].some(y=>{
        const pixels=canvas.getContext("2d").getImageData(0,y,canvas.width,32);
        return new Set(new Uint32Array(pixels.data.buffer)).size > 32;
      });
    },null,{timeout:30000,polling:300});
    if(process.env.LEARN_SCREENSHOTS) await page.screenshot({path:process.env.LEARN_SCREENSHOTS+"/wallpaper-"+slug+".png"});
    await page.click("#hudBtn");
    assert(await page.isHidden("#wipe") && await page.isHidden("#keep"));
    assert((await page.textContent("#info")).includes(name+" · Temporary desktop"));
    await page.click("#screen");
    await page.keyboard.press("Alt+Enter");
    assert.match(await sh('for i in $(seq 80); do hyprctl clients | grep -qi "class: foot" && { echo ready;break; };sleep .2; done'),/ready/);
    await page.evaluate(async ()=>{
      const disk=await (await navigator.storage.getDirectory()).getDirectoryHandle("kwdisk");
      await disk.getFileHandle("preserve");
      if(localStorage.getItem("unomarchy.keep")!=="1")throw Error("storage setting changed");
    });
    if(process.env.LEARN_SCREENSHOTS) await page.screenshot({path:process.env.LEARN_SCREENSHOTS+"/hyprland-"+slug+".png"});
    if (slug === "gruvbox") {
      // Exercise the real plugin client on images without socat.
      assert.equal(await sh("omarchy-menu summon"),"ok");
      assert.equal(await sh('for i in $(seq 40); do hyprctl layers | grep -q omarchy-menu && { echo drawn;break; };sleep .2; done'),"drawn");
      await sh("omarchy-menu close");
    }
    console.log("ok",slug,"Hyprland, Quickshell, menu, wallpaper, terminal and saved desktop isolation",ready+" ms");
  }
  assert.deepEqual(errors,[]);
} finally { await browser?.close(); server.kill(); }
