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

export function installNative({ tiler, bar, openGuest, autoOpen }) {
  const launcher = document.createElement("button");
  launcher.textContent = "◎";
  launcher.title = "Web preview · host browser";
  launcher.setAttribute("aria-label", "Open web preview");
  launcher.className = "w";
  bar.append(launcher);
  // Key events inside a cross-origin document never reach the shell's lock
  // listener. Revoke focus before anyone types into the lock screen.
  const overlays = [...document.querySelectorAll("#lock, #saver")];
  const previews = new Set();
  function syncLock() {
    const blocked = overlays.some(o => o.classList.contains("on"));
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
      <style>
      .native-web{height:100%;display:flex;flex-direction:column;background:var(--background);color:var(--foreground);font:13px var(--ui)}
      .native-web form,.native-web footer{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:9px 12px}
      .native-web form{border-bottom:1px solid var(--dim)}
      .native-web button,.native-web a,.native-web input{font:inherit;color:inherit;background:color-mix(in srgb,currentColor 8%,transparent);border:0;border-radius:5px;padding:7px 10px}
      .native-web button,.native-web a{cursor:pointer;text-decoration:none}
      .native-web button:hover,.native-web a:hover,.native-web :focus-visible{outline:2px solid var(--accent)}
      .native-web input{min-width:60px;flex:1;user-select:text}
      .native-web button[type=submit]{background:var(--accent);color:var(--background);font-weight:bold}
      .native-web main{flex:1;min-height:0;overflow:auto;display:grid;place-items:center}
      .native-web article{max-width:48ch;padding:24px;line-height:1.75}
      .native-web strong,.native-web h2{color:var(--accent)}
      .native-web iframe{border:0;width:100%;height:100%;background:white}
      .native-web main:has(iframe){display:block}
      .native-web footer{font-size:12px;border-top:1px solid var(--dim)}
      .native-web footer span{flex:1;min-width:12ch}
      .native-web [hidden]{display:none}
      </style>
      <form><strong>Web</strong><input aria-label="URL to preview" placeholder="https://…" autocomplete="off" spellcheck="false" dir="ltr">
        <button type="submit">Preview</button><button type="button" aria-label="Close web preview">×</button></form>
      <main><article><h2>Web preview</h2>
      <p>Use your host browser to open a public HTTPS page inside this tile. Requests use your computer’s connection, even if Linux is offline.</p>
      <p>Some sites block embedding. If the page is blank or blocked, open the address in a new tab or in Linux Chromium. Use a new tab for sign-ins.</p></article></main>
      <footer><span role="status">No page loaded</span><a target="_blank" rel="noopener noreferrer" hidden>New tab ↗</a>
        <button type="button" title="Send the entered address to Linux Chromium">Chromium</button></footer>`;
    const get = selector => element.querySelector(selector);
    const input = get("input"), main = get("main"), status = get("[role=status]"), tab = get("a");
    const win = {
      key: "host-web-" + ++sequence, title: "Web preview", appId: "unomarchy-web", element,
      host: {
        focus() { if (!element.contains(document.activeElement)) input.focus({preventScroll:true}); },
        close() { previews.delete(element); main.replaceChildren(); tiler.unmount(win); }
      }
    };
    get("[aria-label='Close web preview']").onclick = win.host.close;
    function address() {
      const url = previewAddress(input.value, location.origin);
      if (!url) {
        status.textContent = "Enter a public HTTPS address without credentials.";
        input.focus();
      }
      return url;
    }
    input.oninput = () => {
      tab.hidden = true;
      tab.removeAttribute("href");
      status.textContent = "Preview to load the new address.";
    };
    get("footer button").onclick = () => {
      const url = input.value.trim() ? address() : "";
      if (url !== null) openGuest(url);
    };
    get("form").onsubmit = event => {
      event.preventDefault();
      const url = address();
      if (!url) return;
      input.value = url;
      tab.href = url;
      tab.hidden = false;
      const frame = document.createElement("iframe");
      if (!("credentialless" in frame)) {
        main.replaceChildren();
        status.textContent = "Isolated preview unavailable. Open this address in a new tab or Chromium.";
        return;
      }
      frame.title = "Host web preview";
      frame.credentialless = true;
      frame.sandbox = "allow-scripts";
      frame.referrerPolicy = "no-referrer";
      frame.allow = "camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'; fullscreen 'none'";
      frame.src = url;
      main.replaceChildren(frame);
      // The load event also fires for refused frames. Keep both exits visible.
      status.textContent = "Host connection · Buttons use the entered URL, even after navigation.";
    };
    previews.add(element);
    syncLock();
    tiler.mount(win);
  }
  launcher.onclick = open;
  if (autoOpen) open();
}
