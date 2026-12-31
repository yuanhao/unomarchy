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
    controls.append(link("All themes", "/themes"));
    return;
  }

  let timer;
  function runTour() {
    let n = 0, lastFocus;
    const steps = [];
    const step = (hint, done) => steps.push({ hint, done });
    if (id === "themes") {
      step(`Open the theme picker with ${mod} + Ctrl + T, or use Appearance → Theme in the menu. Choose Gruvbox.`, () => getTheme() === "gruvbox");
    } else {
      step(`Press ${mod} + Enter to open a terminal on workspace 1.`, list => list.length >= 1);
      step(`Press ${mod} + Enter again. Watch how the two windows tile.`, list => list.length >= 2);
      if (id === "hyprland") {
        // The second window splits the longer axis. In portrait it is
        // usually below the first, even if the device has since rotated.
        step(() => {
          const arrows = { l: "←", r: "→", u: "↑", d: "↓" };
          const direction = Object.keys(arrows).find(d => tiler.neighbor(d));
          return `Use ${mod} + ${arrows[direction] || "an arrow"} to focus the other terminal.`;
        }, list => {
          const key = list.find(w => w.focused)?.key;
          return key != null && lastFocus != null && lastFocus !== key;
        });
      }
      step(`Press ${mod} + 2 to move to workspace 2. Your windows stay on 1.`, () => tiler.workspace() === 2);
      if (id === "omarchy") step(`Press ${mod} + 1 to return to your terminals.`, list => tiler.workspace() === 1 && list.length >= 2);
    }
    const label = { themes: "Pick a theme", hyprland: "Tile windows", omarchy: "First steps" }[id];
    function update() {
      if (!steps[n]) {
        clearInterval(timer);
        heading.textContent = "Lesson complete";
        text.dataset.complete = "true";
        text.textContent = id === "themes" ? "Gruvbox is active on this desktop." :
          id === "hyprland" ? "You tiled and focused windows, then switched workspaces." : "You opened two terminals and found them again.";
        controls.replaceChildren(link("Next lesson →", "/play/" + ({ omarchy: "hyprland", hyprland: "themes", themes: "linux" })[id]));
        controls.append(button("Copy link", b => share(b, "/play/" + id)), link("Explore", "/explore"));
        track("lesson_complete", { lesson: id, seconds: performance.now() / 1000 });
        return;
      }
      heading.textContent = label + " · " + (n + 1) + "/" + steps.length;
      const { hint } = steps[n];
      text.textContent = typeof hint === "function" ? hint() : hint;
    }
    shareControls("/play/" + id);
    update();
    timer = setInterval(() => {
      if (document.hidden || guide.hidden) return;
      const list = tiler.windows().filter(w => w.ws === 1 && /foot|terminal|kitty|ghostty/i.test(w.appId));
      if (steps[n].done(list)) {
        lastFocus = list.find(w => w.focused)?.key;
        n++;
        update();
      }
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
