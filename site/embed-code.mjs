import { embedTarget } from "./routes.mjs";

// Only reviewed routes on this site or a loopback preview can produce HTML.
// A copied snippet never contains a visitor's query, progress or credentials.
export function embedCode(path, origin = globalThis.location?.origin || "https://unomarchy.com") {
  const local = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::[0-9]{1,5})?$/;
  if (origin !== "https://unomarchy.com" && !local.test(origin))
    throw new Error("Use the Unomarchy site or a local preview.");
  const target = embedTarget("/embed" + path);
  if (!target)
    throw new Error("Choose a published lesson or app.");
  const suffix = new URLSearchParams(globalThis.location?.search).getAll("track").includes("0") ? "?track=0" : "";
  const name = { terminal: "Terminal", vim: "Vim", python: "Python", git: "Git", linux: "Linux", omarchy: "Omarchy", hyprland: "Hyprland" };
  const title = Object.hasOwn(name, target.id) ? name[target.id] : target.id.replaceAll("-", " ");
  const label = target.kind === "learn" ? "lesson" : "app";
  return `<iframe title="Unomarchy ${title} ${label}" src="${origin}/embed${path}${suffix}" loading="lazy"
  allow="cross-origin-isolated" referrerpolicy="no-referrer"
  style="width:100%;height:480px;border:0;display:block"></iframe>
<a href="${origin}${path}${suffix}" target="_blank" rel="noopener noreferrer">Open the ${title} ${label} on Unomarchy ↗</a>`;
}
