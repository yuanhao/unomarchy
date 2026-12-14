// Host-rendered, opt-in preview. Never accept navigation from the guest,
// postMessage, query parameters, or a link supplied by a framed page.
const local = host => ["localhost", "127.0.0.1", "[::1]"].includes(host);
export function previewAddress(raw, origin) {
  const value = raw.trim();
  if (!value || /[\s\\\x00-\x1f\x7f]/.test(value)) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : "https://" + value);
    const host = url.hostname;
    const dev = local(new URL(origin).hostname) && local(host) && url.protocol === "http:";
    if (url.username || url.password || url.origin === origin) return null;
    if (!dev && (url.protocol !== "https:" || !host.includes(".") || host.endsWith(".") ||
        /(?:^|\.)(?:localhost|local|internal)$|^[\d.]+$|^\[/i.test(host))) return null;
    return url.href;
  } catch { return null; }
}

// Cross-origin frame errors are opaque. Always offer a user-initiated
// exit using the validated address, including before the first preview.
export function webActions(value, entered, origin) {
  const url = previewAddress(value, origin);
  return {
    url,
    message: url && url === entered
      ? "Blank or refused? Open the entered address in a new tab or Chromium."
      : url ? "Preview here or open directly." : "Host network"
  };
}

// The shell can observe only addresses submitted in its own controls.
export function addressHistory() {
  let index = -1;
  const entries = [];
  return {
    visit(url) {
      if (url !== entries[index]) {
        entries.splice(index + 1);
        entries.push(url);
        index++;
      }
    },
    move(delta) { if (entries[index + delta]) index += delta; },
    get url() { return entries[index] || ""; },
    get back() { return index > 0; },
    get forward() { return index + 1 < entries.length; }
  };
}

export function browserChoice(store, supported) {
  let preferred = supported && store.get("browserChoice", "") === "web" ? "web" : "linux";
  return {
    get preferred() { return preferred; },
    save(name) {
      if (name !== "linux" && !(name === "web" && supported)) return false;
      preferred = name;
      store.set("browserChoice", name);
      return store.get("browserChoice", "") === name;
    }
  };
}

export function installNative({ tiler, bar, openGuest, openLinux, autoOpen, starting = false, store, notify }) {
  const supported = "credentialless" in document.createElement("iframe");
  const choice = browserChoice(store, supported);
  const launcher = document.createElement("button");
  launcher.textContent = "◎";
  launcher.title = "Choose browser";
  launcher.setAttribute("aria-label", launcher.title);
  launcher.className = "w";
  launcher.disabled = starting;
  bar.append(launcher);
  const picker = document.createElement("dialog");
  picker.className = "web-picker";
  picker.setAttribute("aria-label", "Choose browser");
  picker.innerHTML = `
    <header><strong>Choose browser</strong><button aria-label="Close chooser">×</button></header>
    <button data-browser="web"><strong>◎ &nbsp;Unomarchy Web</strong><small>Fast browsing for sites that allow embedding. Uses this computer’s connection.</small></button>
    <button data-browser="linux"><strong>▣ &nbsp;Linux browser</strong><small>Chromium or your configured Linux default. Uses the guest’s files, profile and network.</small></button>
    <label><input type="checkbox"> Save my choice for the Browser shortcut on this device</label>`;
  document.body.append(picker);
  const rows = [...picker.querySelectorAll("[data-browser]")];
  const remember = picker.querySelector("input");
  if (!supported) {
    rows[0].disabled = true;
    rows[0].querySelector("small").textContent = "Unavailable here. This browser lacks isolated frame support.";
  }
  picker.querySelector("header button").onclick = () => picker.close();
  for (const row of rows) row.onclick = () => {
    const name = row.dataset.browser;
    if (remember.checked && !choice.save(name)) notify("Preference applies to this session only.");
    picker.close();
    if (name === "web") open();
    else openLinux();
  };
  launcher.onclick = () => {
    for (const row of rows) row.classList.toggle("preferred", row.dataset.browser === choice.preferred);
    remember.checked = false;
    picker.showModal();
  };
  const overlays = [...document.querySelectorAll("#lock, #saver")];
  const previews = new Set();
  function syncLock() {
    const blocked = overlays.some(o => o.classList.contains("on"));
    if (blocked && picker.open) picker.close();
    for (const tile of previews) {
      if (blocked && tile.contains(document.activeElement)) document.activeElement.blur();
      tile.inert = blocked;
    }
  }
  const observer = new MutationObserver(syncLock);
  for (const overlay of overlays) observer.observe(overlay, { attributes:true, attributeFilter:["class"] });
  let sequence = 0;
  function open() {
    const element = document.createElement("section");
    element.className = "native-web";
    element.innerHTML = `
      <header><strong>◎ Unomarchy Web</strong><nav aria-label="Open pages"></nav>
        <button aria-label="Add tab" title="New tab">+</button>
        <button aria-label="Close Unomarchy Web" title="Close window">×</button></header>
      <form><button type="button" aria-label="Previous entered address" title="Previous entered address">←</button>
        <button type="button" aria-label="Next entered address" title="Next entered address">→</button>
        <button type="button" aria-label="Reload entered address" title="Reload entered address">↻</button>
        <input aria-label="Entered address" title="Address you entered. Links inside pages can lead elsewhere." placeholder="Enter a website…" autocomplete="off" spellcheck="false" dir="ltr">
        <button type="submit" title="Try loading this page inside Unomarchy Web">Preview</button></form>
      <footer><span role="status"></span><a target="_blank" rel="noopener noreferrer" title="Open the typed address in your regular browser" hidden>New tab ↗</a>
        <button title="Send the entered address to Linux Chromium">Chromium</button></footer>`;
    const get = selector => element.querySelector(selector);
    const input = get("input"), status = get("[role=status]"), external = get("a");
    const guestButton = get("footer button");
    if (starting) {
      guestButton.disabled = true;
      guestButton.textContent = "Linux starting…";
    }
    const [back, forward, reload] = element.querySelectorAll("form button");
    const win = {
      key: "host-web-" + ++sequence, title: "Unomarchy Web", appId: "unomarchy-web", element,
      host: {
        focus() { if (!element.contains(document.activeElement)) input.focus({preventScroll:true}); },
        close() { previews.delete(element); element.querySelectorAll("main").forEach(m=>m.remove()); tiler.unmount(win); }
      }
    };
    const tabs = [];
    let current;
    function update() {
      const { history } = current;
      back.disabled = !history.back;
      forward.disabled = !history.forward;
      reload.disabled = !history.url;
      const actions = webActions(input.value, history.url, location.origin);
      external.hidden = !actions.url;
      if (actions.url) external.href = actions.url;
      else external.removeAttribute("href");
      status.textContent = actions.message;
    }
    function select(tab) {
      if (current) current.draft = input.value;
      current = tab;
      for (const item of tabs) {
        item.page.hidden = item !== tab;
        item.label.classList.toggle("selected", item === tab);
        item.name.setAttribute("aria-pressed", String(item === tab));
      }
      input.value = tab.draft;
      update();
      input.focus();
      input.select();
    }
    function newTab() {
      const page = document.createElement("main");
      page.innerHTML = `<article><strong>◎</strong><h2>Unomarchy Web</h2>
      <p>Enter a public HTTPS address above. Pages load through your computer, even when Linux is offline.</p>
      <p>Some sites block embedding. Use <b>New tab ↗</b> for sign-ins or <b>Chromium</b> to open the address in Linux.</p></article>`;
      element.insertBefore(page, get("footer"));
      const label = document.createElement("div");
      label.innerHTML = '<button>New tab</button><button aria-label="Close tab">×</button>';
      const name = label.firstElementChild;
      const tab = { page, label, name, history: addressHistory(), draft: "" };
      name.onclick = () => select(tab);
      label.lastElementChild.onclick = () => {
        const i = tabs.indexOf(tab);
        tabs.splice(i, 1);
        label.remove();
        page.remove();
        if (!tabs.length) newTab();
        else if (current === tab) select(tabs[Math.min(i, tabs.length-1)]);
      };
      get("nav").append(label);
      tabs.push(tab);
      select(tab);
      get("nav").scrollLeft = get("nav").scrollWidth;
    }
    function address() {
      const url = previewAddress(input.value, location.origin);
      if (!url) {
        status.textContent = "Enter a public HTTPS address without credentials.";
        input.focus();
      }
      return url;
    }
    function render() {
      const url = current.history.url;
      input.value = url;
      current.name.textContent = new URL(url).hostname;
      update();
      if (!supported) {
        status.textContent = "Isolated preview unavailable. Use a new tab or Chromium.";
        return;
      }
      const frame = document.createElement("iframe");
      frame.title = "Unomarchy Web page";
      frame.credentialless = true;
      frame.sandbox = "allow-scripts";
      frame.referrerPolicy = "no-referrer";
      frame.allow = "camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'; fullscreen 'none'";
      frame.src = url;
      current.page.replaceChildren(frame);
    }
    input.oninput = update;
    get("footer button").onclick = () => {
      const url = input.value.trim() ? address() : "";
      if (url !== null) openGuest(url);
    };
    get("form").onsubmit = event => {
      event.preventDefault();
      const url = address();
      if (url) { current.history.visit(url); render(); }
    };
    back.onclick = () => { current.history.move(-1); render(); };
    forward.onclick = () => { current.history.move(1); render(); };
    reload.onclick = render;
    get('[aria-label="Add tab"]').onclick = newTab;
    get('[aria-label="Close Unomarchy Web"]').onclick = win.host.close;
    previews.add(element);
    syncLock();
    newTab();
    tiler.mount(win);
  }
  if (autoOpen) open();
  function linuxReady() {
    starting = false;
    launcher.disabled = false;
    for (const tile of previews) {
      const button = tile.querySelector("footer button");
      button.disabled = false;
      button.textContent = "Chromium";
    }
  }
  return { open, linuxReady, get preferred() { return choice.preferred; } };
}
