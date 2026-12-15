// Usage counts (PostHog): a page view, a desktop start and how long it took. Nothing typed, no
// address beyond the page's path, no click capture, no recording, no cookie. The visitor is a random
// id kept in this browser. Each event carries unomarchy's version and where the visit came from: the
// referring site's domain (never its address) and the address's utm_source / utm_medium /
// utm_campaign. Off on localhost and with ?track=0.
import { VERSION } from "/version.mjs";
const KEY = "phc_l1jtx4tZRSCf0wcwuvPgC6fXGpyvOxus4bsqOS4BOI2", HOST = "https://us.i.posthog.com/i/v0/e/";
const off = /^(localhost|127\.|\[::1\])/.test(location.hostname) || location.protocol === "file:" || new URLSearchParams(location.search).get("track") === "0";
function who() { try { let id = localStorage.getItem("unomarchy.visitor"); if (!id) { id = crypto.randomUUID(); localStorage.setItem("unomarchy.visitor", id); } return id; } catch { return "no-storage"; } }
// Read once, when the visit lands, and kept for this tab (sessionStorage), so a desktop started two
// pages later still counts toward the channel that brought the visitor. Our own pages send no referrer.
function source() {
  try {
    const saved = sessionStorage.getItem("unomarchy.source"); if (saved) return JSON.parse(saved);
    const s = {}, q = new URLSearchParams(location.search);
    let ref = ""; try { ref = document.referrer ? new URL(document.referrer).hostname : ""; } catch {}
    if (ref && ref !== location.hostname) s.$referring_domain = ref;
    for (const k of ["utm_source", "utm_medium", "utm_campaign"]) if (q.get(k)) s[k] = q.get(k).slice(0, 80);
    sessionStorage.setItem("unomarchy.source", JSON.stringify(s)); return s;
  } catch { return {}; }
}
export function track(event, props = {}) {
  if (off) return;
  try {
    fetch(HOST, { method: "POST", keepalive: true, headers: { "content-type": "application/json" },
      body: JSON.stringify({ api_key: KEY, event, distinct_id: who(), properties: { site: "unomarchy", version: VERSION, $current_url: location.origin + location.pathname, $process_person_profile: false, ...source(), ...props } }) }).catch(() => {});
  } catch {}
}
