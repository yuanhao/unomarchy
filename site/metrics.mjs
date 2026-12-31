// A closed vocabulary. Callers can't send the query string, terminal input,
// file contents, exception messages or arbitrary properties as analytics.
import { experience, isGuide } from "./routes.mjs";
const events = new Set(["$pageview", "film_sound", "relay_connected", "start_click", "desktop_start",
  "desktop_ready", "app_start", "app_ready", "app_exit", "start_failed", "link_copy", "lesson_complete", "theme_ready"]);
const pages = new Set(["/", "/desktop", "/index.html", "/fast.html", "/about.html", "/options.html", "/internet.html"]);
export function safePath(path) {
  return typeof path === "string" && (pages.has(path) || isGuide(path) || experience(path)) ? path : null;
}

export function telemetry(event, path, props = {}) {
  if (!events.has(event) || !safePath(path)) return null;
  const values = {};
  if (Number.isFinite(props.seconds) && props.seconds >= 0) values.seconds = Math.min(3600, Math.round(props.seconds * 10) / 10);
  if (props.kept === 1 || props.kept === 0) values.kept = props.kept;
  if (event === "link_copy" && safePath(props.path)) values.target = props.path;
  if (event === "lesson_complete") {
    const task = experience("/play/" + props.lesson);
    if (!task || (path !== "/play/" + task.id && !(path === "/desktop" && task.id === "omarchy"))) return null;
    values.lesson = task.id;
  }
  return values;
}

// Day 1 is the first UTC calendar day with a verified exercise completion.
// Count the first subsequent day in the study window once per browser.
export function completedAgain(storage, now = Date.now()) {
  const key = "unomarchy.firstLessonDay";
  const day = Math.floor(now / 86400000);
  const first = storage.getItem(key);
  if (first === null) storage.setItem(key, String(day));
  else if (day > +first && day - +first <= 6 && !storage.getItem("unomarchy.returned")) {
    storage.setItem("unomarchy.returned", "1");
    return true;
  }
  return false;
}
