import { desktopTour } from "./desktop-lessons.mjs";
import { lessonFor, nextLesson } from "./lessons.mjs";
import { markComplete } from "./progress.mjs";
import { experience } from "./routes.mjs";
import { themes } from "./theme-list.mjs";
import { track, localLink } from "./track.mjs";

// A link is a reference to a reviewed recipe. No user state, program text,
// clipboard data or settings from the source URL are attached to a link.
export async function copyLink(button, path) {
  if (!experience(path)) return;
  const url = localLink(path);
  try {
    await navigator.clipboard.writeText(url);
    const previous = button.textContent;
    button.textContent = "Copied";
    button.disabled = true;
    setTimeout(() => { button.disabled = false; button.textContent = previous; }, 1700);
    track("link_copy", { path });
  } catch {
    window.prompt("Copy this link to a fresh session", url);
  }
}

function button(label, fn) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  b.onclick = () => fn(b);
  return b;
}
function link(label, href) {
  const a = document.createElement("a");
  a.textContent = label;
  a.href = localLink(href);
  return a;
}

export function desktopGuide({ session, tiler, storage, getTheme, modifier: mod, themeApplied }) {
  const id = session?.kind === "play" ? session.id : "omarchy";
  const recipe = session?.theme;
  const guide = document.getElementById("field-guide");
  const toggle = document.getElementById("guide-toggle");
  const heading = document.createElement("h2");
  const status = document.createElement("small");
  const text = document.createElement("p");
  text.setAttribute("aria-live", "polite");
  const controls = document.createElement("div");
  function focusGuest() {
    const current = tiler.windows().find(w => w.focused);
    if (current) tiler.focusKey(current.key);
  }
  async function share(control, path) {
    await copyLink(control, path);
    if (document.activeElement === control || document.activeElement === document.body) focusGuest();
  }
  function show(visible) {
    const closing = !visible && !guide.hidden;
    guide.hidden = !visible;
    if (closing) focusGuest();
    toggle.setAttribute("aria-expanded", String(visible));
  }
  const hide = button("×", () => show(false));
  hide.className = "close";
  hide.setAttribute("aria-label", "Hide guide");
  guide.append(hide, status, heading, text);
  if (document.getElementById("touch-keys")) {
    const hint = document.createElement("small");
    hint.className = "key-hint";
    hint.textContent = "Tap each key in order on the bottom bar. Tap ⋯ for more keys.";
    guide.append(hint);
  }
  guide.append(controls);
  function showStorage() {
    const { kept, why } = storage();
    toggle.textContent = innerWidth < 750 ? "?" : session ? "Guide" : kept ? "Saved" : "Temporary";
    toggle.title = kept ? "Saved in this browser · Open guide" : "Temporary · Open guide";
    toggle.setAttribute("aria-label", toggle.title);
    status.textContent = kept ? "Saved in this browser" : "Temporary · changes won’t be saved";
    if (why) status.title = why;
  }
  showStorage();
  addEventListener("resize", showStorage);
  // A full disk can change storage status after the session starts.
  window.addEventListener("storage-mode-changed", showStorage);
  toggle.hidden = false;
  toggle.onclick = () => { showStorage(); show(guide.hidden); };
  show(!!session);

  function shareControls(path) {
    controls.replaceChildren(button("Copy link", b => share(b, path)));
    if (session) controls.append(button("Reset", () => {
      if (confirm("Restart this temporary session? Its changes will be lost.")) location.reload();
      else focusGuest();
    }));
    controls.append(link("Explore", "/explore"));
  }

  if (recipe) {
    heading.textContent = themeApplied ? recipe.name : "Theme unavailable";
    text.textContent = themeApplied ? `Use ${mod} + 2 to see the wallpaper and ${mod} + 1 to return to the terminal. This link starts fresh with ${recipe.name}.` :
      "This image could not load " + recipe.name + ". Choose another theme or retry.";
    shareControls("/try/" + recipe.slug);
    controls.append(link("Open in Hyprland", "/hyprland/" + recipe.slug));
    controls.append(link("All themes", "/themes"));
    return;
  }

  function runTour() {
    const lesson = lessonFor(id);
    const tour = desktopTour(lesson, tiler, getTheme);
    shareControls("/play/" + id);

    const plain = line => line.replaceAll("`", "").replace(/\bAlt(?= \+| and an arrow)/g, mod);
    function note(title, lines) {
      const details = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = title;
      details.append(summary);
      for (const line of lines) {
        const p = document.createElement("p");
        p.textContent = plain(line);
        details.append(p);
      }
      guide.append(details);
      return details;
    }
    const help = note("Hint", [lesson.hint]);
    const solution = lesson.solution && note("Show solution", lesson.solution);
    function update() {
      heading.dataset.step = tour.index + 1;
      heading.textContent = lesson.title + " · " + (tour.index + 1) + "/" + lesson.steps.length;
      text.textContent = tour.instruction(mod);
      help.open = false;
    }
    update();
    const timer = setInterval(() => {
      if (document.hidden || guide.hidden || !tour.advance()) return;
      if (tour.index < lesson.steps.length) return update();
      clearInterval(timer);
      help.remove();
      solution?.remove();
      delete heading.dataset.step;
      heading.textContent = "Lesson complete";
      text.dataset.complete = "true";
      text.textContent = plain(lesson.result);
      if (!markComplete(id)) text.append(" This browser couldn’t save your progress.");
      note("Try a variation", [lesson.variation]);
      const next = nextLesson(id);
      controls.replaceChildren();
      if (next) controls.append(link("Next lesson →", "/play/" + next.slug));
      controls.append(button("Copy link", b => share(b, "/play/" + id)), link("All lessons", "/learn"));
      track("lesson_complete", { lesson: id, seconds: performance.now() / 1000 });
    }, 140);
  }
  if (session) runTour();
  else {
    heading.textContent = "Welcome to Omarchy";
    text.textContent = `Use ${mod} + Space for the menu, ${mod} + Enter for a terminal and ${mod} + K for shortcuts.`;
    controls.append(button("Take the tour", () => {
      // A tour needs a predictable initial state. Never replace a live desktop.
      if (tiler.windows().length || tiler.workspace() !== 1) {
        window.open(localLink("/play/omarchy"), "_blank", "noopener,noreferrer");
      } else runTour();
    }), link("Explore", "/explore"), button("Share theme", b => {
      const current = themes.find(t => t.slug === getTheme());
      if (current) share(b, "/try/" + current.slug);
      else text.textContent = "Only packaged themes can be shared. Pick one in Appearance → Theme.";
    }));
  }
}
