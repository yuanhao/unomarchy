import { experience } from "./routes.mjs";
import { track } from "./track.mjs";
import { copyLink } from "./playground.mjs";
import { softKeys } from "./touch-keys.mjs";
import { startSolo } from "./solo.mjs";
import { lessons, lessonFor, nextLesson } from "./lessons.mjs";
import { markComplete } from "./progress.mjs";
import { verifyTask } from "./lab-checks.mjs";

const el = id => document.getElementById(id);
const session = experience(location.pathname);
const names = { terminal: "Terminal", vim: "Vim", python: "Python" };
const input = session?.app;
const exercise = session?.kind === "play" ? lessonFor(session.id) : null;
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

// Keep author text inert. A pair of backticks only changes the typeface.
function writeText(element, text) {
  element.replaceChildren();
  text.split("`").forEach((value, i) => {
    if (i % 2 === 0) element.append(value);
    else {
      const code = document.createElement("code");
      code.textContent = value;
      element.append(code);
    }
  });
}

function lesson(task) {
  el("tutorial").hidden = false;
  el("guideLink").href = "/learn/" + task.slug;
  const section = { linux: "Linux", extra: "More practice", community: "Community" }[task.track];
  const count = lessons.filter(l => l.track === task.track).length;
  el("lessonNumber").textContent = task.order
    ? `${section} · ${task.order}/${count} · ${task.minutes} min`
    : `${section} · ${task.minutes} min`;
  el("task").textContent = task.title;
  writeText(el("goal"), task.goal);
  for (const step of task.steps) {
    const li = document.createElement("li");
    writeText(li, step);
    el("steps").append(li);
  }
  writeText(el("hint"), task.hint);
  if (task.solution) {
    el("solution").hidden = false;
    for (const command of task.solution) {
      const li = document.createElement("li");
      const code = document.createElement("code");
      code.textContent = command;
      li.append(code);
      el("commands").append(li);
    }
  }
  el("check").onclick = async () => {
    el("check").disabled = true;
    try {
      const retry = await verifyTask(linux.vm, task);
      if (retry) {
        el("answer").textContent = retry;
        return;
      }
      el("answer").textContent = "✓ Lesson complete";
      if (!markComplete(task.slug)) el("answer").append(". This browser couldn’t save your progress.");
      el("answer").classList.add("verified");
      el("instructions").hidden = true;
      el("followUp").hidden = false;
      writeText(el("result"), task.result);
      writeText(el("variation"), task.variation);
      el("lessonBody").scrollTop = 0;
      el("check").hidden = true;
      const next = nextLesson(task.slug);
      el("continue").href = next ? "/play/" + next.slug : "/learn";
      el("continue").textContent = !next ? "All lessons →" : task.track === "linux" && next.track === "extra" ? "Try a bonus lab →" : "Next lesson →";
      el("continue").hidden = false;
      track("lesson_complete", { lesson: task.slug, seconds: performance.now() / 1000 });
    } catch { el("answer").textContent = "Couldn’t check your work. Try again when the prompt is ready."; }
    finally { el("check").disabled = false; if (!exited) linux.focus(); }
  };
}

async function start() {
  if (!label) { message("Choose a Linux app above."); return; }
  document.title = (exercise?.title || label) + " · Unomarchy";
  const nav = document.querySelector('nav a[href="/app/' + input + '"]');
  nav.setAttribute("aria-current", "page");
  el("surface").setAttribute("aria-label", label);
  el("restart").onclick = reset;
  el("share").onclick = share;
  el("help").href = exercise ? "/app/" + input : "/play/" + (input === "terminal" ? "linux" : input);
  if (exercise) { el("help").textContent = "Just " + label; lesson(exercise); }
  track("$pageview");
  track("app_start");
  if (!window.crossOriginIsolated || typeof SharedArrayBuffer !== "function" || !globalThis.WebAssembly?.Suspending) {
    track("start_failed");
    return message("Open this page in an up-to-date desktop browser with WebAssembly JSPI and cross-origin isolation enabled.");
  }
  const reminder = setTimeout(() => message("Still loading this app. Check your connection or retry.", true), 35000);
  try {
    linux = await startSolo({
      app: input, exercise: !!exercise, container: el("surface"), onStatus: message,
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
    el("check").disabled = false;
    linux.focus();
    track("app_ready", { seconds: performance.now() / 1000 });
  } catch (error) {
    console.error("Failed to start the Linux app", error);
    track("start_failed");
    message("The app couldn’t start. Check your connection and try again.", true);
  } finally { clearTimeout(reminder); }
}
start();
