// Desktop activities check the windows the learner can see. Keep action
// checks in reviewed code and leave all lesson copy in the course catalog.
function snapshot(tiler) {
  const terminals = tiler.windows().filter(w => /foot|terminal|kitty|ghostty/i.test(w.appId));
  const workspace = tiler.workspace();
  return {
    workspace, terminals,
    first: terminals.filter(w => w.ws === 1),
    second: terminals.filter(w => w.ws === 2),
    focused: terminals.find(w => w.focused && w.ws === workspace)?.key,
  };
}

const has = (windows, key) => windows.some(w => w.key === key);
const one = s => s.workspace === 1 && s.first.length >= 1;
const samePair = (s, prev) => s.first.length === 2 && prev.first.every(w => has(s.first, w.key));
const visitSecond = (s, prev) => s.workspace === 2 && samePair(s, prev);

// Keep the window keys across steps. A new terminal cannot stand in for
// one the learner should have moved or returned to the tiled layout.
export function desktopChecks(tiler, getTheme) {
  const mode = (w, name) => tiler.frame(w.key)?.classList.contains(name);
  // Tiled full screen hides the other frame without setting the full class.
  const tiledPair = s => s.workspace === 1 && s.focused != null && s.first.length === 2 && s.first.every(w => {
    const frame = tiler.frame(w.key);
    return frame && frame.style.display !== "none" && !frame.classList.contains("full") && !frame.classList.contains("floating");
  });
  const restored = (s, prev) => tiledPair(s) && samePair(s, prev);
  const toggle = name => [
    one, tiledPair,
    (s, prev) => s.workspace === 1 && samePair(s, prev) && s.first.some(w => mode(w, name)),
    restored,
  ];
  const split = s => s.first.length === 1 && s.second.length === 1;
  const revisit = workspace => (s, prev) => s.workspace === workspace && split(s) &&
    s.first[0].key === prev.first[0].key && s.second[0].key === prev.second[0].key;
  return {
    omarchy: [one, tiledPair, visitSecond, restored],
    hyprland: [
      one, tiledPair,
      (s, prev) => restored(s, prev) && s.focused !== prev.focused,
      visitSecond,
    ],
    workspaces: [
      one,
      (s, prev) => s.workspace === 2 && s.first.length === 1 && has(prev.first, s.first[0].key),
      (s, prev) => s.workspace === 2 && split(s) && s.first[0].key === prev.first[0].key,
      revisit(1),
      revisit(2),
    ],
    "move-windows": [
      s => one(s) && s.first.length === 1 && s.focused != null,
      (s, prev) => s.workspace === 2 && s.focused === prev.focused,
      (s, prev) => s.workspace === 1 && !s.first.length && s.second.length === 1 && has(s.second, prev.focused),
      (s, prev) => s.workspace === 2 && has(prev.second, s.focused),
      (s, prev) => s.workspace === 1 && s.focused === prev.focused,
    ],
    fullscreen: toggle("full"),
    floating: toggle("floating"),
    themes: [
      () => globalThis.picker?.opened || getTheme() === "gruvbox",
      () => getTheme() === "gruvbox",
    ],
    arrange: [
      tiledPair,
      (s, prev) => s.workspace === 2 && split(s) && has(prev.first, s.first[0].key) && has(prev.first, s.second[0].key),
      (s, prev) => s.workspace === 2 && !s.second.length && !has(s.terminals, prev.second[0].key) && has(s.first, prev.first[0].key),
      (s, prev) => s.workspace === 1 && s.first.length === 1 && !s.second.length && has(s.first, prev.first[0].key),
    ],
  };
}

export function desktopTour(lesson, tiler, getTheme) {
  const checks = desktopChecks(tiler, getTheme)[lesson.slug];
  if (!checks || checks.length !== lesson.steps.length) throw Error("Missing desktop steps for " + lesson.slug);
  let index = 0, previous;
  return {
    get index() { return index; },
    instruction(mod) {
      // The second tile can appear below the first on a narrow display.
      if (lesson.slug === "hyprland" && index === 2) {
        const arrows = { l: "←", r: "→", u: "↑", d: "↓" };
        const toward = Object.keys(arrows).find(d => tiler.neighbor(d));
        if (toward) return `Press ${mod} + ${arrows[toward]} to focus the other tile. Watch the border move.`;
      }
      return lesson.steps[index].replaceAll("`", "").replace(/\bAlt\b/g, mod);
    },
    advance() {
      const current = snapshot(tiler);
      if (!checks[index]?.(current, previous)) return false;
      previous = current;
      index++;
      return true;
    },
  };
}
