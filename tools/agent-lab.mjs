import { agents, agentFiles } from "./agent-files.mjs";

// Only served by the opt-in local development server. Never launch a selection.
async function attach(files) {
  const entries = Array.from(files, file => [file.name, file]);
  const { fs } = agentFiles(entries);
  for (const [name, file] of entries) {
    status.textContent = "Checking " + name + "…";
    const [size, expected] = agents[name];
    if (size !== file.size) throw Error("Unexpected size for " + name);
    const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    const hex = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
    if (hex !== expected) throw Error("Unexpected build of " + name);
  }
  await window.vm.mount("/mnt/agents", fs, { readOnly: true });
  status.textContent = "In a terminal try /mnt/agents/" + entries[0][0] + " --version";
  button.textContent = "Dismiss";
  button.onclick = () => panel.remove();
}

const panel = document.createElement("aside");
panel.style.cssText = "position:fixed;bottom:1rem;left:1rem;z-index:2147483647;background:#181926;color:#eee;padding:12px;border-radius:8px;font:14px system-ui;pointer-events:auto";
const status = document.createElement("span");
status.textContent = "Offline agent lab · Waiting for desktop…";
const button = document.createElement("button");
button.style.marginLeft = "12px";
button.textContent = "Choose executables";
button.disabled = true;
const picker = document.createElement("input");
picker.type = "file";
picker.multiple = true;
picker.hidden = true;
panel.append(status, button, picker);
document.body.append(panel);
const ready = setInterval(async () => {
  if (!window.readyMs || !window.vm) return;
  clearInterval(ready);
  const variant = document.querySelector?.('meta[name="arm-lab"]')?.content;
  status.textContent = "Offline agent lab · ARM64 Linux" + (variant ? " · " + variant : "");
  if (document.querySelector?.('meta[name="wasi-gzip"]')) {
    try {
      const {installWasiGzip,installWasiSearch}=await import("./wasi-lab.mjs");
      const {serveWasiPrograms}=await import("/vendor/unkernel/web.mjs");
      const res=await fetch("/lab-gzip.wasm");
      if(!res.ok) throw Error("WASI filter unavailable");
      await installWasiGzip(window.vm,serveWasiPrograms,new Uint8Array(await res.arrayBuffer()));
      status.textContent+=" · /tmp/uno-gzip ready";
      if (document.querySelector('meta[name="wasi-search"]')) {
        try {
          const search=await fetch("/lab-search.wasm");
          if(!search.ok) throw Error("Search unavailable");
          await installWasiSearch(window.vm,new Uint8Array(await search.arrayBuffer()));
          status.textContent+=" · /tmp/uno-search ready";
        } catch { status.textContent+=" · use grep for search"; }
      }
    } catch { status.textContent+=" · WASI unavailable, use gzip"; }
  }
  button.disabled = false;
}, 250);
button.onclick = () => picker.click();
picker.onchange = async () => {
  if (!picker.files.length) return;
  button.disabled = true;
  try {
    await attach(picker.files);
  } catch (error) {
    status.textContent = error.message;
    picker.value = "";
  } finally {
    button.disabled = false;
  }
};
