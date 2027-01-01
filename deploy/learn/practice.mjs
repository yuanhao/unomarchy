import { KEY, HOST } from "../../site/posthog.mjs";

const el = id => document.getElementById(id);

// Only fetch another theme when the visitor requests a preview.
const previews = el("previews");
previews.hidden = false;
for (const button of previews.querySelectorAll("button")) {
  button.onclick = () => {
    el("theme-preview").src = "/" + button.dataset.theme + ".jpg";
    el("theme-preview").alt = "Four tiled windows on the Omarchy desktop with the " + button.textContent + " theme";
    for (const other of previews.querySelectorAll("button"))
      other.setAttribute("aria-pressed", String(other === button));
  };
}

// Some browsers expose Global Privacy Control to JS without a request header.
if (navigator.globalPrivacyControl === true) {
  for (const a of document.querySelectorAll("a[href]")) {
    if (a.origin === "https://unomarchy.com") a.search = "?track=0";
  }
}

// One page view and explicit course handoffs only. Never join a visitor
// across origins or record arbitrary URLs or referring pages.
function countVisits() {
  const origin = "https://learn.unomarchy.com";
  if (location.origin !== origin || self !== top || navigator.globalPrivacyControl === true ||
      new URL(el("progress").href).searchParams.get("track") === "0") return;
  const key = "unomarchy.learn.visitor";
  let id;
  try {
    id = localStorage.getItem(key);
    if (!id) { id = crypto.randomUUID(); localStorage.setItem(key,id); }
  } catch { return; }
  const send = (event,props) => fetch(HOST,{
    method:"POST", credentials:"omit", keepalive:true, referrerPolicy:"no-referrer",
    headers:{"content-type":"application/json"},
    body:JSON.stringify({api_key:KEY,event,distinct_id:id,properties:{
      site:"unomarchy",surface:"learn_home",$current_url:origin + "/",$process_person_profile:false,...props
    }})
  }).catch(()=>{});
  send("$pageview");
  // Select only the links from the generated catalog before any clicks.
  const allowed = new Set([...document.querySelectorAll("#lessons ol a")].map(a=>a.pathname));
  allowed.add("/learn");
  document.addEventListener("click", event => {
    const a = event.target.closest("a");
    if (event.isTrusted && a?.origin === "https://unomarchy.com" && allowed.has(a.pathname))
      send("learn_open",{target:a.pathname});
  });
}
countVisits();
