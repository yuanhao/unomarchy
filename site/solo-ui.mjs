import { experience } from "./routes.mjs";
import { track } from "./track.mjs";
import { copyLink } from "./playground.mjs";
import { softKeys } from "./touch-keys.mjs";
import { startSolo } from "./solo.mjs";
const el = id => document.getElementById(id);
const session = experience(location.pathname);
const names = { terminal: "Terminal", vim: "Vim", python: "Python" };
const input = session?.app;
const label = names[input];
let linux, removeKeys, exited = false;
function message(text, retry = false) {
  el("stage").textContent = text;
  el("waiting").hidden = false;
  el("retry").hidden = !retry;
}
function reset() {
  if (!linux || exited || confirm("Start over? Files in this temporary session will be lost.")) location.reload();
  else linux.focus();
}
async function share() {
  const button = el("share");
  await copyLink(button, location.pathname);
  // Disabling the copied button can move focus to the body. Leave any
  // other control the visitor chose during the clipboard request alone.
  if (!exited && (document.activeElement === button || document.activeElement === document.body)) linux?.focus();
}

async function start() {
  if (!label) { message("Choose a Linux app above."); return; }
  document.title = label + " · Unomarchy";
  const nav = document.querySelector('nav a[href="/app/' + input + '"]');
  nav.setAttribute("aria-current", "page");
  el("surface").setAttribute("aria-label", label);
  el("restart").onclick = reset;
  el("share").onclick = share;
  track("$pageview");
  track("app_start");
  if (!window.crossOriginIsolated || typeof SharedArrayBuffer !== "function" || !globalThis.WebAssembly?.Suspending) {
    track("start_failed");
    return message("Open this page in an up-to-date desktop browser with WebAssembly JSPI and cross-origin isolation enabled.");
  }
  const reminder = setTimeout(() => message("Still loading this app. Check your connection or retry.", true), 35000);
  try {
    linux = await startSolo({
      app: input, container: el("surface"), onStatus: message,
      onExit(code) {
        exited = true;
        removeKeys?.();
        track("app_exit");
        // Ctrl+D returns Bash's last status, including 130 after Ctrl+C.
        if (input === "terminal" && code !== 0) message("Terminal closed with exit status " + code + ".", true);
        else message(code === 0 ? label + " closed." : label + " stopped unexpectedly.", true);
      }
    });
    if (exited) return;
    removeKeys = softKeys(el("surface"), { focus: linux.focus });
    el("waiting").hidden = true;
    el("sessionState").textContent = "Temporary · reload or close to discard changes";
    linux.focus();
    track("app_ready", { seconds: performance.now() / 1000 });
  } catch (error) {
    console.error("Failed to start the Linux app", error);
    track("start_failed");
    message("The app couldn’t start. Check your connection and try again.", true);
  } finally { clearTimeout(reminder); }
}
start();
