// A completion belongs to this browser. Each exercise keeps its own key so
// independent tabs cannot overwrite one another's progress.
import { lessons, lessonFor } from "./lessons.mjs";
const prefix = "unomarchy.learn.v1.";
export function markComplete(slug) {
  if (!lessonFor(slug) || window.self !== window.top) return false;
  try { localStorage.setItem(prefix + slug, "1"); return true; }
  catch { return false; }
}
export function completedLessons() {
  try {
    return new Set(lessons.filter(l => localStorage.getItem(prefix + l.slug) === "1").map(l => l.slug));
  } catch { return null; }
}
export function clearProgress() {
  try { for (const l of lessons) localStorage.removeItem(prefix + l.slug); return true; }
  catch { return false; }
}
