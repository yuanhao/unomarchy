import { KEY, HOST } from "../../site/posthog.mjs";

const el = id => document.getElementById(id);
const questions = [
  ["Which command creates a folder called notes?", ["cd notes","mkdir notes","ls"], 1,
    ["cd enters a folder that already exists.", "", "ls lists what’s here. Look for a command that makes a directory."]],
  ["How do you enter the notes folder?", ["pwd","ls","cd notes"], 2,
    ["pwd prints your current location.", "ls lists files and folders without moving.", ""]],
  ["How do you print the path to your current folder?", ["pwd","cd ..","mkdir notes"], 0,
    ["", "cd .. takes you back to the parent folder.", "mkdir makes a new folder. You’re already inside notes."]]
];
const buttons = [...el("choices").querySelectorAll("button")];
let step = 0;
el("choices").hidden = false;
buttons.forEach((button,i) => {
  button.onclick = () => {
    const [,,correct,hints] = questions[step];
    if (i !== correct) {
      el("answer").textContent = hints[i] + " Try again.";
      return;
    }
    step++;
    if (step === questions.length) {
      el("choices").hidden = true;
      el("question").textContent = "/home/student/notes";
      el("answer").textContent = "You created a directory, entered it and checked its path.";
      el("try").hidden = false;
      el("try").focus({preventScroll:true});
      return;
    }
    el("folder").textContent = step === 1 ? "~" : "~/notes";
    el("count").textContent = (step + 1) + " / " + questions.length;
    const [next,choices] = questions[step];
    el("question").textContent = next;
    buttons.forEach((b,j) => b.textContent = choices[j]);
    el("answer").textContent = "Correct. " + (step===1 ? "mkdir makes a directory." : "cd changes your working directory.");
    el("question").focus({preventScroll:true});
  };
});

// One page view and explicit course handoffs only. Never join a visitor
// across origins or record quiz answers, arbitrary URLs or referring pages.
function countVisits() {
  const origin = "https://learn.unomarchy.com";
  if (location.origin !== origin || self !== top || navigator.globalPrivacyControl === true ||
      new URL(el("try").href).searchParams.get("track") === "0") return;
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
  const allowed = new Set([...document.querySelectorAll(".tracks a")].map(a=>a.pathname));
  allowed.add("/learn");
  allowed.add("/create-lesson");
  document.addEventListener("click", event => {
    const a = event.target.closest("a");
    if (event.isTrusted && a?.origin === "https://unomarchy.com" && allowed.has(a.pathname))
      send("learn_open",{target:a.pathname});
  });
}
countVisits();
