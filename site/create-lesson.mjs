import { validateLesson } from "./lesson-schema.mjs";
import { lessonFor } from "./lessons.mjs";
import { verifyTask } from "./lab-checks.mjs";
import { track } from "./track.mjs";

const el = id => document.getElementById(id);
const value = id => el(id).value.trim();
let draft, session, checking = false;

// Keep the example usable even if an author publishes a lesson with this ID.
const initialSlug = el("slug").defaultValue;
for (let n = 2; lessonFor(el("slug").defaultValue); n++)
  el("slug").defaultValue = initialSlug + "-" + n;

function readDraft() {
  const check = { kind: value("kind"), path: value("path") };
  if (check.kind === "file" && el("exact").checked) {
    check.content = el("content").value;
    // Pasted text may already include one or more final line breaks.
    if (!el("newline").checked) check.content = check.content.replace(/\n+$/, "");
    else if (!check.content.endsWith("\n")) check.content += "\n";
  }
  const lesson = {
    slug: value("slug"), track: "community", title: value("title"),
    goal: value("goal"), minutes: Number(value("minutes")),
    steps: value("steps").split("\n").map(line => line.trim()).filter(Boolean),
    result: value("result"), hint: value("hint"), variation: value("variation"),
    checks: [check]
  };
  if (value("author")) lesson.author = value("author");
  return lesson;
}

// The preview only renders text and code spans. Lesson prose is never passed
// to the terminal, the address bar, browser storage or usage events.
function render(node, text) {
  node.replaceChildren(...text.split("`").map((part, i) => {
    if (i % 2 === 0) return part;
    const code = document.createElement("code");
    code.textContent = part;
    return code;
  }));
}

function controls() {
  el("download").disabled = el("copy").disabled = !draft;
  el("start").disabled = !draft;
  el("start").hidden = !!session;
  el("terminal").hidden = el("stop").hidden = !session;
  el("grade").hidden = !session?.linux;
  el("grade").disabled = !draft || checking;
}

function refresh() {
  el("fileOptions").hidden = value("kind") !== "file";
  el("match").hidden = !el("exact").checked;
  el("manual").hidden = true;
  el("output").value = "";
  el("exportStatus").textContent = "";
  el("status").classList.remove("pass");
  if (session?.linux) el("status").textContent = "The check now uses your updated draft.";
  const item = readDraft();
  el("time").textContent = item.minutes + " min";
  el("heading").textContent = item.title;
  render(el("preview-goal"), item.goal);
  render(el("tip"), item.hint);
  render(el("expected"), item.result);
  render(el("extra"), item.variation);
  el("instructions").replaceChildren(...item.steps.map(step => {
    const li = document.createElement("li");
    render(li, step);
    return li;
  }));
  try {
    if (lessonFor(item.slug)) throw Error("That lesson ID is in use. Choose another.");
    validateLesson(item, item.slug + ".json");
    draft = item;
    el("invalid").textContent = "";
  } catch (error) {
    draft = null;
    el("invalid").textContent = error.message;
  }
  controls();
}

const json = () => JSON.stringify(draft, null, 2) + "\n";
el("download").onclick = () => {
  if (!draft) return;
  const link = document.createElement("a");
  link.download = draft.slug + ".json";
  link.href = URL.createObjectURL(new Blob([json()], { type: "application/json" }));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  el("exportStatus").textContent = "Prepared " + link.download;
};
el("copy").onclick = async () => {
  const item = draft;
  if (!item) return;
  try {
    await navigator.clipboard.writeText(json());
    if (item === draft) el("exportStatus").textContent = "Lesson JSON copied.";
  } catch {
    if (item !== draft) return;
    el("manual").hidden = false;
    el("output").value = json();
    el("output").select();
  }
};

function end(message) {
  const old = session;
  session = null;
  old?.removeKeys?.();
  old?.linux?.vm.stop();
  el("surface").replaceChildren();
  document.body.classList.remove("ready");
  el("status").classList.remove("pass");
  el("status").textContent = message;
  controls();
}

el("stop").onclick = () => end("Session discarded. The draft is still here.");
el("start").onclick = async event => {
  if (!event.isTrusted || !draft || session) return;
  if (window.self !== window.top || !window.crossOriginIsolated ||
      !globalThis.SharedArrayBuffer || !globalThis.WebAssembly?.Suspending) {
    el("status").textContent = "Open this page directly in a current desktop browser to test Linux. You can still export your lesson.";
    return;
  }
  const run = session = {};
  const status = text => { if (session === run) el("status").textContent = text; };
  controls();
  status("Preparing a temporary terminal…");
  try {
    const [{ startSolo }, { softKeys }] = await Promise.all([
      import("./solo.mjs"), import("./touch-keys.mjs"), import("/config.js")
    ]);
    if (session !== run) return;
    // Keep an abandoned boot separate from the next session's terminal.
    const host = document.createElement("div");
    el("surface").append(host);
    const linux = await startSolo({
      container: host, app: "terminal", exercise: true, onStatus: status,
      onExit: () => { if (session === run) end("Terminal closed. Start a new test to try again."); }
    });
    if (session !== run) { await linux.vm.stop(); return; }
    run.linux = linux;
    document.body.classList.add("ready");
    run.removeKeys = softKeys(host, { focus: linux.focus });
    controls();
    status("Try the steps, then check your work.");
    el("terminal").scrollIntoView({ block: "center" });
    linux.focus();
  } catch {
    if (session === run) end("Linux couldn’t start. Retry or download your lesson to test later.");
  }
};

el("grade").onclick = async () => {
  const run = session, item = draft;
  if (!run?.linux || !item || checking) return;
  checking = true;
  controls();
  try {
    const retry = await verifyTask(run.linux.vm, item);
    if (run !== session || item !== draft) return;
    el("status").textContent = retry || "✓ The result matches your lesson.";
    el("status").classList.toggle("pass", !retry);
  } catch {
    if (run === session && item === draft) el("status").textContent = "Couldn’t check your work. Try again when the prompt is ready.";
  } finally {
    checking = false;
    controls();
    if (run === session && item === draft) run.linux.focus();
  }
};

el("draft").addEventListener("submit", event => event.preventDefault());
el("draft").addEventListener("input", refresh);
window.addEventListener("pagehide", () => {
  end("");
  el("incoming").value = el("importStatus").textContent = "";
  el("draft").reset();
  refresh();
});
refresh();
el("editor").hidden = false;
// The copied instructions are identical for everyone. Never include a draft,
// clipboard contents, or the page URL in the prompt.
el("copySkill").hidden = el("importer").hidden = false;
el("copySkill").onclick = async () => {
  const button = el("copySkill"), message = el("skillStatus");
  button.disabled = true;
  el("skillFallback").hidden = true;
  try {
    const res = await fetch(el("skill").pathname, {credentials:"omit", redirect:"error"});
    if (!res.ok) throw Error();
    const instructions = await res.text();
    if (!instructions.startsWith("---\nname: unomarchy-lesson\n")) throw Error();
    const prompt = "Create a beginner lesson about [your topic]. Give me editor-ready JSON, a way to test it and a separate embed template for after publication. Follow these instructions.\n\n" + instructions;
    try {
      await navigator.clipboard.writeText(prompt);
      message.textContent = "Copied. Replace [your topic] when you paste it into your agent.";
    } catch {
      message.textContent = "Select the instructions and copy them into your agent.";
      el("skillFallback").hidden = false;
      el("skillText").value = prompt;
      el("skillText").select();
    }
  } catch {
    message.textContent = "Couldn’t load the instructions. Try downloading SKILL.md.";
  } finally { button.disabled = false; }
};

const example = json();
el("loadDraft").onclick = () => {
  const message = el("importStatus");
  if (session) {
    message.textContent = "End the current Linux test before loading another draft.";
    return;
  }
  let item;
  try {
    const input = value("incoming");
    const fenced = /^```(?:json)?\s*\n([\s\S]*?)\n```$/i.exec(input);
    item = JSON.parse(fenced ? fenced[1] : input);
    validateLesson(item, typeof item?.slug === "string" ? item.slug + ".json" : "");
    if (item.track !== "community" || item.solution || item.checks.length !== 1 ||
        item.checks[0].kind === "absent" || item.checks[0].mode !== undefined)
      throw Error("The editor supports one community file or directory check. Use the repository for permissions, multiple checks or a solution.");
    if (lessonFor(item.slug)) throw Error("That lesson ID is in use. Change the slug in the JSON.");
  } catch (error) {
    message.textContent = error instanceof SyntaxError ? "Paste just the JSON object. Leave out the embed HTML and explanation." : error.message;
    return;
  }
  if (json() !== example && !confirm("Replace your current draft? Download it first if you want to keep it.")) {
    message.textContent = "Your current draft is unchanged.";
    return;
  }

  for (const key of ["slug","title","goal","minutes","result","hint","variation","author"])
    el(key).value = item[key] ?? "";
  el("steps").value = item.steps.join("\n");
  const check = item.checks[0], content = check.content ?? "";
  el("kind").value = check.kind;
  el("path").value = check.path;
  el("exact").checked = check.content !== undefined;
  el("newline").checked = content.endsWith("\n");
  el("content").value = content.endsWith("\n\n") ? content : content.replace(/\n$/, "");
  refresh();
  el("incoming").value = "";
  message.textContent = "Draft loaded. Review the steps below, then choose Test in Linux.";
  el("title").focus();
};

track("$pageview");
