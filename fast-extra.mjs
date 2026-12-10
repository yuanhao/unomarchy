// More of the page-drawn shell (fast.html): a searchable panel used for emojis, the clipboard history and
// the small information panels, and the dock. Omarchy's own where it can be: the emoji list and its search
// (emojis.json, EmojiSearch.js), the dock's pinned list (shell.json), the sizes (Style.qml's arithmetic).
// The drawing is this page's.

// createList: one card, a search line, rows or a grid. open({ title, placeholder, items, grid, filter, onPick, note })
// items: [{ label, detail, glyph, value }]; onPick(item, { shift }) ; no onPick: the rows only inform.
export function createList({ el, host }) {
  const S = { opened: false, o: null, q: "", shown: [], sel: 0 };
  el.innerHTML = `<div class="card"><div class="head"><span class="ph"></span><span class="txt"></span></div><div class="body"></div><div class="note"></div></div>`;
  const body = el.querySelector(".body");
  function draw() {
    const o = S.o; if (!o) return; el.querySelector(".ph").textContent = S.q ? "" : o.placeholder || o.title; el.querySelector(".txt").textContent = S.q;
    S.shown = o.filter ? o.filter(o.items, S.q) : o.items.filter((i) => !S.q || `${i.label} ${i.detail || ""}`.toLowerCase().includes(S.q.toLowerCase()));
    S.sel = Math.max(0, Math.min(S.sel, S.shown.length - 1)); body.className = "body " + (o.grid ? "grid" : "rows") + (o.plain ? " plain" : ""); body.style.gridTemplateColumns = o.cols ? `repeat(${o.cols}, 1fr)` : "";
    body.replaceChildren(...S.shown.slice(0, o.grid ? 400 : 200).map((it, i) => { const d = document.createElement("div"); d.className = "it" + (i === S.sel && o.onPick ? " sel" : ""); d.dataset.i = i;
      if (o.grid) { d.textContent = it.label; if (it.dim) d.classList.add("dim"); if (it.today) d.classList.add("sel"); } else { if (it.glyph) { const g = document.createElement("span"); g.className = "glyph"; g.textContent = it.glyph; d.append(g); }
        const a = document.createElement("span"); a.className = "label"; a.textContent = it.label; const b = document.createElement("span"); b.className = "detail"; b.textContent = it.detail || ""; d.append(a, b); }
      return d; }));
    el.querySelector(".note").textContent = S.shown.length ? o.note || "" : o.empty || "Nothing here.";
    body.querySelector(".sel")?.scrollIntoView({ block: "nearest" });
  }
  const cols = () => { const k = body.children; if (!S.o?.grid || k.length < 2) return 1; let n = 1; while (n < k.length && k[n].offsetTop === k[0].offsetTop) n++; return n; };
  function pick(shift) { const it = S.shown[S.sel], o = S.o; if (!it || !o.onPick) return; close(); o.onPick(it, { shift }); }
  function open(o) { S.o = o; S.q = ""; S.sel = 0; S.opened = true; el.classList.add("open"); el.classList.toggle("wide", !!o.grid); host.takeFocus(); draw(); }
  function close() { if (!S.opened) return; S.opened = false; el.classList.remove("open"); host.restoreFocus(); }
  function key(e) { const c = cols();
    if (e.key === "Escape") { if (S.q) { S.q = ""; S.sel = 0; draw(); } else close(); }
    else if (e.key === "ArrowDown") { S.sel += c; draw(); } else if (e.key === "ArrowUp") { S.sel -= c; draw(); }
    else if (e.key === "ArrowRight" && S.o.grid) { S.sel++; draw(); } else if (e.key === "ArrowLeft" && S.o.grid) { S.sel--; draw(); }
    else if (e.key === "Enter") pick(e.shiftKey); else if (e.key === "Backspace") { S.q = S.q.slice(0, -1); S.sel = 0; draw(); }
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { S.q += e.key; S.sel = 0; draw(); } }
  el.addEventListener("click", (e) => { const d = e.target.closest(".it"); if (d) { S.sel = +d.dataset.i; pick(e.shiftKey); } else if (e.target === el) close(); });
  body.addEventListener("pointermove", (e) => { const d = e.target.closest(".it"); if (d && +d.dataset.i !== S.sel && S.o?.onPick) { body.querySelector(".sel")?.classList.remove("sel"); S.sel = +d.dataset.i; d.classList.add("sel"); } });
  return { open, close, key, paste: (t) => { S.q += t; S.sel = 0; draw(); }, get opened() { return S.opened; }, get title() { return S.o?.title; }, state: S };
}

// The dock: Omarchy's pinned apps (shell.json's dock.pinned, those installed) and the apps with windows open.
// It stays out of the way and comes up when the pointer reaches the bottom edge of the screen.
// host: { apps() -> [{id, name, icon}], iconUrl(name), windows() -> [{key, appId, ws}], focus(key), launch(id), pinned: [ids] }
export function createDock({ el, host }) {
  let shown = false, hideTimer = 0;
  const norm = (s) => String(s || "").toLowerCase().replace(/\.desktop$/, "");
  // A window belongs to an app when its app id is the entry's id, its StartupWMClass or the program it runs.
  // Omarchy's Terminal and Browser entries start whichever program is the default one, so their windows carry that program's id.
  const VIA = { "omarchy-terminal": /^(foot|footclient|kitty|alacritty|ghostty)$/, "omarchy-browser": /^(chromium|chrome|brave|firefox)/ };
  const owns = (a, w) => { const id = norm(w.appId); return !!id && (VIA[norm(a.id)]?.test(id) || id === norm(a.id) || id === norm(a.wmClass) || id === norm((a.exec || "").split(/\s+/)[0].split("/").pop())); };
  function draw() {
    const apps = host.apps(), wins = host.windows(), items = [];
    for (const id of host.pinned) { const a = apps.find((x) => norm(x.id) === norm(id)); if (a) items.push({ a, wins: wins.filter((w) => owns(a, w)) }); }
    for (const w of wins) { if (items.some((i) => i.wins.includes(w))) continue; const a = apps.find((x) => owns(x, w)) || { id: "", name: w.title || w.appId, icon: w.appId }; let it = items.find((i) => i.a === a); if (!it) items.push((it = { a, wins: [], loose: true })); it.wins.push(w); }
    el.replaceChildren(...items.map((it) => { const b = document.createElement("button"); b.title = it.a.name; b.className = it.wins.length ? "run" : "";
      const u = host.iconUrl(it.a.icon); if (u) { const im = document.createElement("img"); im.src = u; im.alt = ""; b.append(im); } else { const s = document.createElement("span"); s.textContent = (it.a.name || "?").slice(0, 1).toUpperCase(); b.append(s); }
      b.onclick = () => { if (it.wins.length) host.focus(it.wins[0].key); else if (it.a.id) host.launch(it.a.id, it.a.name); hide(); }; return b; }));
    return items.length;
  }
  const show = () => { clearTimeout(hideTimer); if (shown) return; if (!draw()) return; shown = true; el.classList.add("open"); };
  const hide = () => { shown = false; el.classList.remove("open"); };
  addEventListener("pointermove", (e) => { if (e.buttons) return; if (e.clientY >= innerHeight - 3) show(); else if (shown && !el.contains(e.target)) { clearTimeout(hideTimer); hideTimer = setTimeout(hide, 350); } }, true);
  el.addEventListener("pointerenter", () => clearTimeout(hideTimer)); el.addEventListener("pointerleave", () => { hideTimer = setTimeout(hide, 350); });
  return { show, hide, refresh: () => { if (shown) draw(); }, get opened() { return shown; } };
}
