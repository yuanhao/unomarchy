import { track, localLink } from "/track.mjs";
track("$pageview");

// The featured collection works without filtering. The fragment keeps the
// chosen view local and leaves canonical URLs and copied examples unchanged.
const filters = document.querySelector(".filters");
if (filters) {
  const tabs = Array.from(filters.querySelectorAll("button[data-audience]"));
  const groups = document.querySelectorAll("[data-collection]");
  function show() {
    const current = tabs.find(tab => "#" + tab.dataset.audience === location.hash) || tabs[0];
    const audience = current.dataset.audience;
    for (const tab of tabs) tab.setAttribute("aria-pressed", String(current === tab));
    let total = 0;
    for (const group of groups) {
      let visible = 0;
      for (const item of group.querySelectorAll("[data-for]")) {
        item.hidden = audience === "all" ? item.hasAttribute("data-extra") : !item.dataset.for.split(" ").includes(audience);
        if (!item.hidden) visible++;
      }
      group.hidden = !visible;
      total += visible;
    }
    filters.querySelector("[role=status]").textContent = total + (total === 1 ? " example" : " examples");
  }
  for (const tab of tabs) tab.addEventListener("click", () => {
    const url = new URL(location.href);
    url.hash = tab === tabs[0] ? "" : tab.dataset.audience;
    history.replaceState(null, "", url);
    show();
  });
  window.addEventListener("hashchange", show);
  show();
  filters.hidden = false;
}

// Only the paths written by the page generator are shareable. Keep unrelated
// parameters, fragments and the visitor's files out of the recipient's link.

for (const button of document.querySelectorAll("button[data-copy]")) {
  const path = button.dataset.copy;
  const url = new URL(localLink(path));
  if (url.origin !== location.origin || url.pathname !== path) continue;
  const label = button.textContent;
  let timer;
  button.hidden = false;
  button.addEventListener("click", async () => {
    clearTimeout(timer);
    const previous = button.parentElement.querySelector(".copy-url");
    try {
      await navigator.clipboard.writeText(url.href);
      previous?.remove();
      button.textContent = "Copied!";
      button.classList.add("copy-ok");
      track("link_copy", { path });
      timer = setTimeout(() => {
        button.textContent = label;
        button.classList.remove("copy-ok");
      }, 2400);
    } catch {
      const field = previous || document.createElement("input");
      field.className = "copy-url";
      field.type = "text";
      field.value = url.href;
      field.readOnly = true;
      field.setAttribute("aria-label", "Copy this address");
      if (!previous) button.after(field);
      field.focus();
      field.select();
      button.textContent = "Copy below";
    }
  });
}
