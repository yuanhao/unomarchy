// Route names are shared by the Worker, local server and browser. A public
// recipe selects a known task, never an editor command, file or image.
import { themes } from "./theme-list.mjs";

export const apps = ["terminal", "vim", "python"];
const lessons = { omarchy: null, hyprland: null, themes: null, vim: "vim", python: "python", linux: "terminal", git: "terminal" };
export function experience(path) {
  const match = /^\/(try|app|play)\/([a-z0-9-]+)$/.exec(path);
  if (!match) return null;
  const [, kind, id] = match;
  if (kind === "try") {
    const theme = themes.find(t => t.slug === id);
    return theme ? { kind, id, theme } : null;
  }
  if (kind === "play") return Object.hasOwn(lessons, id) ? { kind, id, app: lessons[id] } : null;
  return apps.includes(id) ? { kind, id, app: id } : null;
}

export function isGuide(path) {
  if (/^\/(about|how-it-works|keybindings|themes|try-omarchy|try-omarchy-on-(mac|linux|windows|chromebook)|explore|learn|omarchy-vs-traditional-desktop)$/.test(path)) return true;
  return path.startsWith("/learn/") && Object.hasOwn(lessons, path.slice(7)) ||
    path.startsWith("/themes/") && themes.some(t => t.slug === path.slice(8));
}

export function pageFor(path) {
  const session = experience(path);
  if (session) return session.app ? "/solo.html" : "/fast.html";
  if (isGuide(path)) return path + ".html";
  if (path === "/desktop") return "/fast.html";
  if (path === "/") return "/home.html";
  return null;
}

export function previousAddress(url) {
  const path = url.pathname;
  if (path === "/" && [...url.searchParams.keys()].some(k => !/^(utm_\w+|fbclid|gclid|msclkid|ref|track)$/.test(k))) return "/desktop";
  if (path === "/home.html") return "/";
  if (path.endsWith(".html") && isGuide(path.slice(0, -5))) return path.slice(0, -5);
  return null;
}

// Exercises deliberately ignore all machine options including wipe, relay,
// keyboard overrides, disk selection and inspection flags. Opt-out is handled
// directly by track.mjs, never by the guest.
export function desktopOptions(session, search) {
  return new URLSearchParams(session ? "keep=0&net=0&warm=0&super=alt" : search);
}
