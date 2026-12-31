// Track only known product outcomes and listed routes. No URL parameters,
// DOM capture, clipboard, commands, exception details, or session replay.
import { VERSION } from "./version.mjs";
import { completedAgain, telemetry } from "./metrics.mjs";
import { KEY, HOST } from "./posthog.mjs";
const optedOut = new URLSearchParams(location.search).getAll("track").includes("0");
const off = optedOut || navigator.globalPrivacyControl === true || location.hostname !== "unomarchy.com";

// The only cross-origin handoff is the fixed Learn homepage. Never copy
// the current address, query or fragment into it.
const learnHome = "https://learn.unomarchy.com/";
const canForwardOptOut = url => url.origin === location.origin || url.href === learnHome;
export function localLink(path) {
  const url = new URL(path, location.href);
  if (optedOut && canForwardOptOut(url)) url.searchParams.set("track", "0");
  return url.href;
}
if (optedOut) {
  const follow = event => {
    const link = event.target.closest?.("a[href]");
    if (link && !link.getAttribute("href").startsWith("#") && canForwardOptOut(link))
      link.href = localLink(link.href);
  };
  for (const type of ["click", "auxclick", "contextmenu"]) document.addEventListener(type, follow, true);
}

// Deliberately coarse attribution. Do not retain arbitrary referral URLs or
// campaign strings supplied by a visitor.
function source() {
  const known = ["github", "youtube", "omarchy", "reddit", "x", "class", "guide", "meetup"];
  const from = new URLSearchParams(location.search).get("utm_source");
  if (from === "learn" || known.includes(from)) return from;
  try {
    const host = new URL(document.referrer).hostname;
    if (host === location.hostname) return "internal";
    return known.find(name => host === name + ".com" || host.endsWith("." + name + ".com")) ||
      (host === "omarchy.org" ? "omarchy" : "other");
  } catch { return "direct"; }
}

let cardID;
export function track(event, props) {
  if (off) return;
  try {
    const path = location.pathname, safe = telemetry(event, path, props);
    if (!safe) return;
    const card = path.startsWith("/embed/");
    if (!card && globalThis.self !== globalThis.top) return;
    // Never join an embedded lab to a reader's first-party history.
    let id;
    if (card) id = cardID ??= crypto.randomUUID();
    else {
      id = localStorage.getItem("unomarchy.visitor");
      if (!id) { id = crypto.randomUUID(); localStorage.setItem("unomarchy.visitor", id); }
    }
    if (event === "lesson_complete") safe.return_days_2_7 = completedAgain(localStorage);
    fetch(HOST, { method: "POST", keepalive: true, referrerPolicy: "no-referrer", credentials: "omit",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ api_key: KEY, event, distinct_id: id, properties: {
        site: "unomarchy", version: VERSION, $current_url: location.origin + path, $process_person_profile: false,
        channel: card ? "embed" : source(), ...safe
      } }) }).catch(() => {});
  } catch { /* Analytics must not block a visit, including when storage is denied. */ }
}
