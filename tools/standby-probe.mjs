// Development fixture for a disposable copy of the desktop only.
// See docs/browser-performance.md. Never load on the public page.
if (!["localhost", "127.0.0.1"].includes(location.hostname) ||
    new URLSearchParams(location.search).get("keep") !== "0")
  throw Error("Standby measurements require a local, disposable disk");

const clocks = () => Math.round(performance.now());
const panel = document.createElement("pre");
panel.style.cssText = "position:fixed;bottom:15px;left:15px;background:#111;color:white;z-index:99999999;padding:12px;max-width:90vw;white-space:pre-wrap";
document.body.append(panel);
const result = { mode:new URLSearchParams(location.search).get("standby"), visible:!document.hidden };
document.addEventListener("visibilitychange", () => { result.visible = false; });
const chromium = () => window.tiler?.windows().find(w => w.appId === "chromium");
async function navigate(key) {
  if (chromium()?.key !== key || !chromium().focused) return;
  result.input = clocks() - result.request;
  await window.pasteText("chrome://version");
  await new Promise(resolve => setTimeout(resolve,2000));
  if (chromium()?.key !== key || !chromium().focused) return;
  for (const type of ["keydown","keyup"])
    document.activeElement.dispatchEvent(new KeyboardEvent(type,{bubbles:true,cancelable:true,key:"Enter",code:"Enter"}));
}
const poll = setInterval(() => {
  const w = chromium();
  if (window.readyMs && !result.desktop) result.desktop = clocks();
  if (w && !result.mount) result.mount = clocks();
  if (!result.request && clocks() - result.desktop > 65000) {
    result.request = clocks();
    window.detach("omarchy-launch-browser");
  }
  if (result.request && result.focus == null && w?.focused && w.ws === window.tiler.workspace()) {
    result.focus = clocks() - result.request;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      result.frame = clocks() - result.request;
      setTimeout(() => navigate(w.key),500);
    }));
  }
  if (result.request && w?.title.includes("About Version")) result.navigation = clocks() - result.request;
  const done = result.navigation != null || clocks() > 210000;
  if (done) clearInterval(poll);
  const status = done ? (result.navigation == null ? "TIMEOUT " : "DONE ") : "";
  panel.textContent = status + JSON.stringify({...result, t:clocks(), marks:window.mark, count:window.tiler?.windows().length});
},25);
