import { experience } from "./routes.mjs";
import { track } from "./track.mjs";
import { copyLink } from "./playground.mjs";
import { softKeys } from "./touch-keys.mjs";
import { startSolo } from "./solo.mjs";

const exercises = {
  linux: {
    title: "Make a directory",
    steps: ["At the prompt, type `mkdir practice` and press Enter.", "Run `ls` to see your new directory."],
    verify: "test -d /home/user/practice",
    retry: "Look for a directory called practice in your home folder.",
    success: "Your practice directory exists.", next: "vim"
  },
  vim: {
    title: "Save your first edit",
    steps: ["Press `i` to enter insert mode.", "Type `hello` and press Escape.", "Type `:w` and press Enter to save notes.md."],
    verify: "test -f /home/user/notes.md && test \"$(head -c 12 /home/user/notes.md)\" = 'hello' && test \"$(wc -c </home/user/notes.md)\" -le 6",
    retry: "Save just the word hello in notes.md. Press Escape, then type :w and press Enter.",
    success: "Vim saved hello to notes.md in this session.", next: "python"
  },
  python: {
    title: "Calculate with Python",
    steps: ["At the Python prompt, type `check(6 * 7)` and press Enter.", "The lesson helper prints your result. Can you get 42 with a different expression?"],
    verify: "test -f /tmp/lesson-answer && test \"$(head -c 8 /tmp/lesson-answer)\" = pass",
    retry: "Use check() around an expression that gives 42.",
    success: "Your expression returned 42.", next: "git"
  },
  git: {
    title: "Start a Git project",
    steps: ["Type `git init demo` and press Enter.", "Inspect the new project with `git -C demo status`."],
    verify: "test -d /home/user/demo/.git && git -C /home/user/demo rev-parse --is-inside-work-tree | grep -qx true",
    retry: "Create a Git repository called demo in your home directory.",
    success: "Git recognizes demo as a working tree.", next: "omarchy"
  }
};

const el = id => document.getElementById(id);
const session = experience(location.pathname);
const names = { terminal: "Terminal", vim: "Vim", python: "Python" };
const input = session?.app;
const exercise = session?.kind === "play" ? exercises[session.id] : null;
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

function lesson(task) {
  el("tutorial").hidden = false;
  el("guideLink").href = "/learn/" + session.id;
  el("task").textContent = task.title;
  for (const step of task.steps) {
    const li = document.createElement("li");
    step.split("`").forEach((value, i) => {
      if (i % 2 === 0) li.append(value);
      else { const code = document.createElement("code"); code.textContent = value; li.append(code); }
    });
    el("steps").append(li);
  }
  el("check").onclick = async () => {
    el("check").disabled = true;
    try {
      // Only a local exit status leaves this check. Input stays in the guest.
      const result = await linux.vm.exec("/usr/bin/bash", ["-c", task.verify], { signal: AbortSignal.timeout(6000) });
      if (result.exitCode !== 0) { el("answer").textContent = task.retry; return; }
      el("answer").textContent = task.success;
      el("answer").classList.add("verified");
      el("check").hidden = true;
      el("continue").href = "/play/" + task.next;
      el("continue").textContent = "Next lesson →";
      el("continue").hidden = false;
      track("lesson_complete", { lesson: session.id, seconds: performance.now() / 1000 });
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
