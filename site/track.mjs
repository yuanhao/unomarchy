// Usage counts (PostHog): page views, a desktop start with the options in its address, when it was
// ready and how long it took, and a few named events the pages send (a click on a Start link, the
// film's sound turned on, the relay connected). Nothing typed, no address beyond the page's path and
// the start's options, no automatic click capture, no recording, no cookie. The visitor is a random
// id kept in this browser. Each event carries unomarchy's version and where the visit came from: the
// referring site's domain (never its address) and utm_source / utm_medium / utm_campaign. Off on
// localhost, and on a page opened with ?track=0.
import { VERSION } from "/version.mjs";
const KEY = "phc_l1jtx4tZRSCf0wcwuvPgC6fXGpyvOxus4bsqOS4BOI2", HOST = "https://us.i.posthog.com/i/v0/e/";
const off = /^(localhost|127\.|\[::1\])/.test(location.hostname) || location.protocol === "file:" || new URLSearchParams(location.search).get("track") === "0";
function who() { try { let id = localStorage.getItem("unomarchy.visitor"); if (!id) { id = crypto.randomUUID(); localStorage.setItem("unomarchy.visitor", id); } return id; } catch { return "no-storage"; } }
// Read on the first tracked page of a tab and kept for that tab (sessionStorage), so a desktop
// started two pages later still counts toward the channel that brought the visitor. Later pages
// could not tell anyway: the Worker sends "referrer-policy: no-referrer", so our own pages pass none.
function source() {
  try { const saved = JSON.parse(sessionStorage.getItem("unomarchy.source")); if (saved && typeof saved === "object") return saved; } catch {}
  const s = {};
  try {
    const q = new URLSearchParams(location.search), ref = document.referrer ? new URL(document.referrer).hostname : "";
    if (ref && ref !== location.hostname) s.$referring_domain = ref;
    for (const k of ["utm_source", "utm_medium", "utm_campaign"]) if (q.get(k)) s[k] = q.get(k).slice(0, 80);
  } catch {}
  try { sessionStorage.setItem("unomarchy.source", JSON.stringify(s)); } catch {}
  return s;
}
export function track(event, props = {}) {
  if (off) return;
  try {
    fetch(HOST, { method: "POST", keepalive: true, headers: { "content-type": "application/json" },
      body: JSON.stringify({ api_key: KEY, event, distinct_id: who(), properties: { site: "unomarchy", version: VERSION, $current_url: location.origin + location.pathname, $process_person_profile: false, ...source(), ...props } }) }).catch(() => {});
  } catch {}
}
