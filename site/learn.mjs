import { lessons } from "./lessons.mjs";
import { completedLessons, clearProgress } from "./progress.mjs";
import { track, localLink } from "./track.mjs";
import { embedCode } from "./embed-code.mjs";

const el = id => document.getElementById(id);
const course = lessons.filter(l => ["linux","omarchy"].includes(l.track));

function refresh() {
  const saved = completedLessons();
  const done = saved || new Set();
  for (const badge of document.querySelectorAll("[data-done]")) badge.hidden = !done.has(badge.dataset.done);
  if (!el("resume")) return;
  for (const link of document.querySelectorAll("[data-lesson]")) {
    const complete = done.has(link.dataset.lesson);
    link.classList.toggle("completed",complete);
    const number = link.querySelector(".number");
    number.dataset.order ??= number.textContent;
    number.textContent = complete ? "✓" : number.dataset.order;
    number.setAttribute("aria-label",complete ? "Completed" : "Lesson " + number.dataset.order);
  }
  for (const mark of el("marks").children) mark.classList.toggle("completed",done.has(mark.dataset.mark));
  const remaining = course.filter(l => !done.has(l.slug));
  el("clear").hidden = !done.size;
  el("score").textContent = remaining.length
    ? (course.length - remaining.length) + " of " + course.length + " complete"
    : "All " + course.length + " lessons complete";
  el("storage").textContent = saved
    ? "This browser remembers completed lessons. Lab files disappear when you leave."
    : "Storage is blocked. You can still practice, but progress won’t be saved.";
  const next = remaining[0] || lessons.find(l=>l.track === "extra" && !done.has(l.slug));
  const cta = el("resume");
  cta.href = localLink(next ? "/learn/" + next.slug : "/explore");
  cta.textContent = !next ? "Explore more →" : !remaining.length ? "Try a bonus lab →" :
    remaining.length === course.length ? "Start the course →" : "Continue learning →";
}
el("clear")?.addEventListener("click", () => {
  if (!confirm("Clear completed lesson marks in this browser? Your desktop and files stay as they are.")) return;
  if (clearProgress()) refresh();
  else el("storage").textContent = "Couldn’t clear marks. Check your browser’s storage settings.";
});
refresh();
addEventListener("pageshow",refresh);
addEventListener("storage",refresh);

for (const details of document.querySelectorAll("[data-embed]")) {
  const path = details.dataset.embed;
  let code;
  try { code = embedCode(path); } catch { continue; }
  details.hidden = false;
  const field = details.querySelector("textarea"), status = details.querySelector("[role=status]");
  field.value = code;
  details.querySelector("[data-snippet]").onclick = async () => {
    try {
      await navigator.clipboard.writeText(code);
      status.textContent = "HTML copied";
      track("embed_copy", {path});
    } catch {
      field.focus();
      field.select();
      status.textContent = "Copy the selected HTML.";
    }
  };
  const button = details.querySelector("[data-preview]");
  function closePreview() {
    details.querySelector("iframe")?.remove();
    button.textContent = "Preview";
    button.setAttribute("aria-expanded","false");
  }
  button.setAttribute("aria-expanded","false");
  button.onclick = () => {
    if (details.querySelector("iframe")) return closePreview();
    const frame = document.createElement("iframe");
    frame.src = "/embed" + path + "?track=0";
    frame.title = "Preview of " + path;
    frame.referrerPolicy = "no-referrer";
    details.append(frame);
    button.textContent = "Close preview";
    button.setAttribute("aria-expanded","true");
  };
  details.ontoggle = () => { if (!details.open) closePreview(); };
}
