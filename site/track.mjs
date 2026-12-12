// Usage counts (PostHog): a page view, a desktop start and how long it took. Nothing typed, no
// address beyond the page's path, no click capture, no recording, no cookie. The visitor is a random
// id kept in this browser. Each event carries unomarchy's version. Off on localhost and with ?track=0.
import { VERSION } from "/version.mjs";
const KEY = "phc_l1jtx4tZRSCf0wcwuvPgC6fXGpyvOxus4bsqOS4BOI2", HOST = "https://us.i.posthog.com/i/v0/e/";
const off = /^(localhost|127\.|\[::1\])/.test(location.hostname) || location.protocol === "file:" || new URLSearchParams(location.search).get("track") === "0";
function who() { try { let id = localStorage.getItem("unomarchy.visitor"); if (!id) { id = crypto.randomUUID(); localStorage.setItem("unomarchy.visitor", id); } return id; } catch { return "no-storage"; } }
export function track(event, props = {}) {
  if (off) return;
  try {
    fetch(HOST, { method: "POST", keepalive: true, headers: { "content-type": "application/json" },
      body: JSON.stringify({ api_key: KEY, event, distinct_id: who(), properties: { site: "unomarchy", version: VERSION, $current_url: location.origin + location.pathname, $process_person_profile: false, ...props } }) }).catch(() => {});
  } catch {}
}
