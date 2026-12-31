import { validateChecks } from "./lab-checks.mjs";
import { desktopChecks } from "./desktop-lessons.mjs";
const states = desktopChecks();
export const desktop = Object.keys(states);
export const extras = new Map([["vim","vim"], ["python","python"], ["git","terminal"]]);
export const tracks = ["omarchy", "linux", "extra", "community"];
const fields = ["slug","track","order","title","goal","minutes","steps","hint","result","variation","checks","solution","author","app"];

function text(value, field, limit) {
  if (typeof value !== "string" || !value.trim() || value.length > limit ||
      /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value))
    throw Error(`${field} needs 1–${limit} printable characters`);
  if ((value.match(/`/g) || []).length % 2) throw Error(`Unmatched backtick in ${field}`);
}

// The author supplies text and data only. Executable bindings stay in the
// reviewed runtime. Neither a URL nor a JSON file can select a shell command.
export function validateLesson(item, filename) {
  if (!item || Object.getPrototypeOf(item) !== Object.prototype) throw Error("Expected one JSON object");
  for (const key of Object.keys(item)) if (!fields.includes(key)) throw Error("Unexpected field " + key);
  const {slug, track, order, minutes} = item;
  if (typeof slug !== "string" || slug.length > 48 || !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(slug) ||
      slug + ".json" !== filename)
    throw Error("Use a lowercase slug that matches the filename");
  // On learn.unomarchy.com a lesson's short URL shares the site's root.
  if (slug === "learn" || slug === "create-lesson" || Object.hasOwn(Object.prototype, slug))
    throw Error(`The lesson ID “${slug}” is reserved. Choose another.`);
  if (!tracks.includes(track)) throw Error("Use track community for a new contribution");
  if (track === "community" ? order !== undefined : !Number.isInteger(order) || order < 1)
    throw Error("Use a positive order for the curriculum and omit order for community lessons");
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 15) throw Error("minutes must be 1–15");
  for (const field of ["title","goal","result","variation","hint"]) text(item[field],field,field === "title" ? 85 : 420);
  for (const field of ["steps","solution"]) {
    if (field === "solution" && item.solution === undefined) continue;
    const steps = item[field];
    if (!Array.isArray(steps) || steps.length < (field === "steps" ? 2 : 1) || steps.length > 8)
      throw Error("Provide 2–8 steps and optionally 1–8 solution steps");
    steps.forEach((s,i) => text(s,field + "[" + i + "]",420));
  }
  if (item.author !== undefined && (typeof item.author !== "string" || !/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(item.author)))
    throw Error("Use a GitHub handle without the @ for author");
  if (desktop.includes(slug) !== (track === "omarchy") || extras.has(slug) !== (track === "extra"))
    throw Error("Desktop and bonus apps require a reviewed exercise binding");
  if (track === "omarchy" && item.steps.length !== states[slug].length)
    throw Error("Match each desktop step to its runtime check");
  if (track === "extra" ? item.app !== extras.get(slug) : item.app !== undefined)
    throw Error("Only built-in bonus lessons specify an app");
  if (track === "linux" || track === "community") validateChecks(item.checks);
  else if (item.checks !== undefined) throw Error("Unexpected checks on a built-in exercise");
  return { ...item, app: track === "omarchy" ? null : item.app || "terminal" };
}
