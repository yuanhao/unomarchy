// Route names are shared by the Worker, local server and browser. A public
// recipe selects a known task, never an editor command, file or image.
import { themes } from "./theme-list.mjs";
import { lessonFor } from "./lessons.mjs";

export const apps = ["terminal", "vim", "python"];

export function embedTarget(path) {
  const match = /^\/embed\/(app|learn)\/([a-z0-9-]+)$/.exec(path);
  if (!match) return null;
  const [, kind, id] = match;
  if (kind === "learn" ? !lessonFor(id) : !apps.includes(id)) return null;
  return { kind, id };
}
export function experience(path) {
  const match = /^\/(try|hyprland|app|play)\/([a-z0-9-]+)$/.exec(path);
  if (!match) return null;
  const [, kind, id] = match;
  if (kind === "try" || kind === "hyprland") {
    const theme = themes.find(t => t.slug === id);
    return theme ? { kind, id, theme } : null;
  }
  if (kind === "play") {
    const lesson = lessonFor(id);
    return lesson ? { kind, id, app: lesson.app } : null;
  }
  return apps.includes(id) ? { kind, id, app: id } : null;
}

export function isGuide(path) {
  if (/^\/(about|how-it-works|keybindings|themes|try-omarchy|try-omarchy-on-(mac|linux|windows|chromebook)|explore|learn|omarchy-vs-traditional-desktop)$/.test(path)) return true;
  return path.startsWith("/learn/") && !!lessonFor(path.slice(7)) ||
    path.startsWith("/themes/") && themes.some(t => t.slug === path.slice(8));
}

export function pageFor(path) {
  if (embedTarget(path)) return "/embed.html";
  const session = experience(path);
  if (session?.kind === "hyprland") return "/index.html";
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
