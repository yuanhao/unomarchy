import { embedTarget } from "./routes.mjs";
import { lessonFor } from "./lessons.mjs";
import { localLink, track } from "./track.mjs";

// The parent selects one reviewed activity by path. It cannot provide commands,
// read the guest, submit work or receive scores through a messaging interface.
const apps = {
  terminal: {
    title: "Open a Linux terminal", goal: "Use Bash in a temporary Arch Linux session.",
    steps: ["Run `pwd` to see your current directory.", "Try `mkdir demo` and then `ls`. Look for your new folder."],
    hint: "Press Enter to run a command. Press the up arrow to recall the last one."
  },
  vim: {
    title: "Write in Vim", goal: "Edit a temporary file called `notes.md` in a real Linux editor.",
    steps: ["Press `i` and type a sentence.", "Press Escape, type `:w` and press Enter to save it."],
    hint: "Press Escape to leave insert mode before typing a command."
  },
  python: {
    title: "Try Python", goal: "Test a few lines of code in an interactive Python session.",
    steps: ["Try `2 ** 8` and press Enter.", "Change the exponent to `9`. How does the result change?"],
    hint: "Two stars raise a number to a power. A single star multiplies."
  }
};
const el = id => document.getElementById(id);
function render(node, text) {
  node.replaceChildren(...text.split("`").map((part, i) => {
    if (i % 2 === 0) return part;
    const code = document.createElement("code");
    code.textContent = part;
    return code;
  }));
}

function preview({ kind, id }) {
  const lesson = kind === "learn" ? lessonFor(id) : null;
  const task = lesson || apps[id];
  const app = lesson ? lesson.app : id;
  document.title = task.title + " · Unomarchy";
  el("kind").textContent = lesson ? lesson.minutes + " min lesson" : "Linux app";
  el("title").textContent = task.title;
  render(el("goal"), task.goal);
  el("message").textContent = "Each session starts fresh. Close it to discard your work.";
  el("open").textContent = "Open in new tab ↗";
  el("open").href = localLink(lesson ? "/play/" + id : "/app/" + id);
  el("open").onclick = event => { if (event.isTrusted) track("embed_launch", { mode: "tab" }); };

  const bars = task.steps.map(() => document.createElement("span"));
  el("progress").append(...bars);
  let step = 0;
  function show(n, hint = false) {
    step = n;
    el("steps").hidden = false;
    el("previous").disabled = n === 0;
    el("next").disabled = n === task.steps.length - 1;
    bars.forEach((bar, i) => bar.classList.toggle("current", i === n));
    el("count").textContent = "Step " + (n + 1) + " / " + task.steps.length;
    el("hint").setAttribute("aria-pressed", String(hint));
    el("hint").textContent = hint ? "Back" : "Hint";
    render(el("step"), hint ? task.hint : task.steps[n]);
    el("steps").scrollTop = 0;
  }
  show(0);
  el("previous").onclick = () => show(step - 1);
  el("next").onclick = () => show(step + 1);
  el("hint").onclick = () => show(step, el("hint").getAttribute("aria-pressed") !== "true");

  // Desktop exercises need a full viewport. An ordinary blog iframe also
  // lacks the shared memory required by Linux. Both use a fresh top-level tab.
  if (!app || !window.crossOriginIsolated || typeof SharedArrayBuffer !== "function" ||
      !globalThis.WebAssembly?.Suspending) return;
  el("start").hidden = false;
  el("start").onclick = event => {
    if (!event.isTrusted) return;
    track("embed_launch", { mode: "inline" });
    run(app, lesson);
  };
}

async function run(app, lesson) {
  let linux, removeKeys, exited = false, ended = false;
  const check = el("check");
  const style = document.createElement("link");
  el("start").hidden = el("preview").hidden = true;
  el("kind").textContent = "Temporary session";
  el("close").hidden = el("bench").hidden = false;
  el("message").textContent = "";
  document.body.classList.add("running", "ready");
  const stage = text => {
    if (ended) return;
    el("stage").hidden = false;
    el("stage").textContent = text;
  };
  // Discard the guest immediately, even if the network is down. Neither
  // an old check nor a late app exit may update the next session.
  el("close").onclick = () => {
    ended = true;
    removeKeys?.();
    if (linux && (lesson || !exited)) void linux.vm.stop().catch(() => {});
    el("card").replaceWith(blankCard.cloneNode(true));
    document.body.classList.remove("running", "ready");
    style.remove();
    preview(target);
    el("start").focus();
    // Cancel a pending boot or retry a failed module download on a fresh page.
    if (!linux) location.replace(localLink(location.pathname));
  };
  try {
    // Defer all kernel and image requests until the reader chooses Run here.
    style.rel = "stylesheet";
    style.href = "/playground.css";
    document.head.append(style);
    const [{ startSolo }, { softKeys }, { verifyTask }] = await Promise.all([
      import("./solo.mjs"), import("./touch-keys.mjs"), import("./lab-checks.mjs"), import("/config.js")
    ]);
    if (ended) return;
    linux = await startSolo({
      container: el("surface"), app, exercise: !!lesson, clipboard: false, onStatus: stage,
      onExit() {
        if (ended) return;
        exited = true;
        removeKeys?.();
        stage(lesson && !check.hidden
          ? "The app closed. You can still check your work before ending this session."
          : "The app closed. End this session to start fresh.");
      }
    });
    if (ended) { await linux.vm.stop(); return; }
    if (!exited) {
      el("stage").hidden = true;
      removeKeys = softKeys(el("surface"), { focus: linux.focus });
      linux.focus();
      track("embed_ready", { mode: "inline" });
      el("steps").addEventListener("click", event => {
        if (!exited && event.detail && event.target.matches("button")) linux.focus();
      });
    }
    if (!lesson) return;
    check.hidden = false;
    check.onclick = async () => {
      check.disabled = true;
      try {
        const retry = await verifyTask(linux.vm, lesson);
        if (ended) return;
        if (retry) {
          el("message").textContent = retry;
          return;
        }
        check.hidden = true;
        if (exited) stage("The app closed. End this session to start fresh.");
        track("embed_complete", { mode: "inline" });
        el("message").classList.add("success");
        render(el("message"), "✓ " + lesson.result);
      } catch {
        if (!ended) el("message").textContent = "Couldn’t check your work. Try again.";
      } finally {
        check.disabled = false;
        if (!ended && !exited) linux.focus();
      }
    };
  } catch {
    stage("Linux couldn’t start here. Try a new tab in a current desktop browser.");
  }
}

const target = embedTarget(location.pathname);
const blankCard = el("card").cloneNode(true);
if (target) preview(target);
else el("message").textContent = "Choose a lesson to get a new link.";
