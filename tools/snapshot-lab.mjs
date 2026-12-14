import * as runtime from "/vendor/unkernel/web.mjs";
import { runSnapshot } from "./snapshot-trial.mjs";
import { agents } from "./agent-files.mjs";

const el = id => document.getElementById(id);
const buttons = [el("python"),el("pi")];
const table = document.querySelector("tbody");
const labels = {cold:"Cold start", live:"Live request", capture:"Capture", pack:"Pack",
  memory:"Memory restore", packed:"Packed restore"};

async function run(file) {
  buttons.forEach(b => b.disabled=true);
  table.replaceChildren();
  const status = el("status");
  try {
    if (file) {
      status.textContent = "Checking Pi…";
      const [size,expected] = agents.pi;
      if (file.size!==size) throw Error("Unexpected Pi executable size");
      const digest = await crypto.subtle.digest("SHA-256",await file.arrayBuffer());
      const hex = Array.from(new Uint8Array(digest), b=>b.toString(16).padStart(2,"0")).join("");
      if (hex!==expected) throw Error("Unexpected Pi build");
    }
    const name = file ? "Pi" : "Python + SQLite";
    status.textContent = "Starting " + name + "…";
    const distro = new URL("/" + window.UNOMARCHY_IMAGE,location.href);
    if (distro.origin !== location.origin) throw Error("Local image required");
    await runSnapshot(runtime,distro.href,file, row => {
      const tr = table.insertRow();
      tr.insertCell().textContent = labels[row.phase];
      tr.insertCell().textContent = row.totalMs.toLocaleString()+" ms";
      tr.insertCell().textContent = row.bytes ? (row.bytes/1048576).toFixed(1)+" MiB" : "—";
      status.textContent = name + " · " + labels[row.phase] + " complete. Testing…";
    });
    status.textContent = name + " · All four restores passed response and isolation checks.";
  } catch (e) {
    status.textContent = "Trial stopped. " + e.message.slice(0,180);
  } finally {
    buttons.forEach(b => b.disabled=false);
    el("file").value = "";
  }
}
el("python").onclick = () => run();
el("pi").onclick = () => el("file").click();
el("file").onchange = e => { if (e.target.files.length) run(e.target.files[0]); };
