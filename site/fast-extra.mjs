// More of the page-drawn shell (fast.html): a searchable panel used for emojis, the clipboard history and
// the small information panels, and the dock. Omarchy's own where it can be: the emoji list and its search
// (emojis.json, EmojiSearch.js), the dock's pinned list (shell.json), the sizes (Style.qml's arithmetic).
// The drawing is this page's.

// createList: one card, a search line, rows or a grid. open({ title, placeholder, items, grid, filter, onPick, note })
// items: [{ label, detail, glyph, value }]; onPick(item, { shift }) ; no onPick: the rows only inform.
export function createList({ el, host }) {
  const S = { opened: false, o: null, q: "", shown: [], sel: 0 };
  el.innerHTML = `<div class="card"><div class="head"><span class="ph"></span><span class="txt"></span><button class="trash">\u{f01b4}</button></div><div class="main"><div class="body"></div><div class="side"><div class="prev"></div><div class="btns"><button data-a="copy"><i>\u{f018f}</i><span></span></button><button data-a="open"><i>\u{f03cc}</i><span></span></button></div></div></div><div class="note"></div><div class="blank"><i>\u{f014c}</i><span></span></div></div>`;
  const body = el.querySelector(".body");
  function draw() {
    const o = S.o; if (!o) return; el.querySelector(".ph").textContent = S.q ? "" : o.placeholder || o.title; el.querySelector(".txt").textContent = o.mask ? "\u2022".repeat(S.q.length) : S.q;
    S.shown = o.filter ? o.filter(o.items, S.q) : o.items.filter((i) => !S.q || `${i.label} ${i.detail || ""}`.toLowerCase().includes(S.q.toLowerCase()));
    S.sel = Math.max(0, Math.min(S.sel, S.shown.length - 1)); body.className = "body " + (o.grid ? "grid" : "rows") + (o.plain ? " plain" : ""); body.style.gridTemplateColumns = o.cols ? `repeat(${o.cols}, 1fr)` : "";
    body.replaceChildren(...S.shown.slice(0, o.grid ? 400 : 200).map((it, i) => { const d = document.createElement("div"); d.className = "it" + (i === S.sel && o.onPick ? " sel" : ""); d.dataset.i = i;
      if (o.grid) { d.textContent = it.label; if (it.dim) d.classList.add("dim"); if (it.today) d.classList.add("sel"); } else { if (it.glyph) { const g = document.createElement("span"); g.className = "glyph"; g.textContent = it.glyph; d.append(g); }
        const a = document.createElement("span"); a.className = "label"; a.textContent = it.label; const b = document.createElement("span"); b.className = "detail"; b.textContent = it.detail || ""; d.append(a, b); }
      return d; }));
    if (o.pane) {
      preview();
      el.querySelector(".blank span").textContent = o.items.length ? (o.noMatch || "").replace("%1", S.q) : o.empty || "";
      el.querySelector('[data-a="copy"] span').textContent = o.copyLabel || "Copy";
      el.querySelector('[data-a="open"] span').textContent = o.openLabel || "Open";
    }
    el.classList.toggle("none", !S.shown.length);
    el.querySelector(".note").textContent = o.pane ? "" : o.ask ? o.note || "" : S.shown.length ? o.note || "" : o.empty || "Nothing here.";
    body.querySelector(".sel")?.scrollIntoView({ block: "nearest" });
  }
  function preview() {
    const it = S.shown[S.sel];
    el.querySelector(".prev").textContent = it ? it.value : "";
    el.querySelector('[data-a="open"]').style.display = it && S.o.canOpen?.(it) ? "" : "none";
  }
  // Navigation never changes the query or the collection. Keep the existing
  // nodes and scroll position. Edits, deletes and new queries still redraw.
  function select(index, reveal = true) {
    const next = Math.max(0, Math.min(index, S.shown.length - 1));
    if (S.sel !== next) {
      const old = S.sel;
      S.sel = next;
      if (S.o.onPick) {
        if (!(S.o.grid && S.shown[old]?.today)) body.children[old]?.classList.remove("sel");
        body.children[next]?.classList.add("sel");
      }
      if (S.o.pane) preview();
    }
    if (reveal && S.o.onPick) body.children[next]?.scrollIntoView({ block: "nearest" });
  }
  const cols = () => { const k = body.children; if (!S.o?.grid || k.length < 2) return 1; let n = 1; while (n < k.length && k[n].offsetTop === k[0].offsetTop) n++; return n; };
  function pick(shift) { const it = S.shown[S.sel], o = S.o; if (!it || !o.onPick) return; close(); o.onPick(it, { shift }); }
  function open(o) { S.o = o; S.q = ""; S.sel = 0; S.opened = true; el.classList.add("open"); el.classList.toggle("wide", !!o.grid); el.classList.toggle("pane", !!o.pane); el.classList.toggle("ask", !!o.ask); el.classList.toggle("why", !!(o.ask && o.note)); host.takeFocus(); draw(); }
  function close() { if (!S.opened) return; S.opened = false; el.classList.remove("open"); host.restoreFocus(); }
  function key(e) {
    if (e.key === "Escape") { if (S.q) { S.q = ""; S.sel = 0; draw(); } else close(); }
    else if (e.key === "ArrowDown") { select(S.sel + cols()); } else if (e.key === "ArrowUp") { select(S.sel - cols()); }
    else if (e.key === "ArrowRight" && S.o.grid) { select(S.sel + 1); } else if (e.key === "ArrowLeft" && S.o.grid) { select(S.sel - 1); }
    else if (e.key === "Delete" && S.o.onDelete) { const it = S.shown[S.sel]; if (it) { S.o.onDelete(it); draw(); } }
    else if (e.key === "Home") { select(0); } else if (e.key === "End") { select(S.shown.length - 1); } else if (e.key === "PageDown") { select(S.sel + 8); } else if (e.key === "PageUp") { select(S.sel - 8); }
    else if (e.key === "Enter" && S.o.ask) { const o = S.o, q = S.q; if (o.onSubmit(q) !== "stay") { if (S.o === o) close(); } }
    else if (e.key === "Enter") pick(e.shiftKey); else if (e.key === "Backspace") { S.q = S.q.slice(0, -1); S.sel = 0; draw(); }
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { S.q += e.key; S.sel = 0; draw(); } }
  el.addEventListener("click", (e) => { const a = e.target.closest("[data-a]"), it = S.shown[S.sel]; if (a && it) { if (a.dataset.a === "copy") pick(true); else { close(); S.o.onOpen?.(it); } return; }
    if (e.target.closest(".trash")) { S.o.onClear?.(); draw(); return; }
    const d = e.target.closest(".it"); if (d) { S.sel = +d.dataset.i; pick(e.shiftKey); } else if (e.target === el) close(); });
  body.addEventListener("pointermove", (e) => { const d = e.target.closest(".it"); if (d && +d.dataset.i !== S.sel && S.o?.onPick) { select(+d.dataset.i, false); } });
  return { open, close, key, paste: (t) => { S.q += t; S.sel = 0; draw(); }, get opened() { return S.opened; }, get title() { return S.o?.title; }, state: S };
}

// The dock: Omarchy's pinned apps (shell.json's dock.pinned, those installed) and the apps with windows open.
// It stays out of the way and comes up when the pointer reaches the bottom edge of the screen.
// host: { apps() -> [{id, name, icon}], iconUrl(name), windows() -> [{key, appId, ws}], focus(key), launch(id), pinned: [ids] }
export function createDock({ el, host }) {
  // Omarchy's dock (plugins/dock): the app grid's button, the pinned apps, then the running ones. Its default
  // visibility is "first-app": out on an empty workspace, tucked under the edge once a window is there (the
  // pointer at the edge brings it back), and on a shelf of the theme's background while windows are behind it.
  let revealed = false, hideTimer = 0, menu = null, visibility = "first-app", background = "auto";   // omarchy-dock visibility | background
  const norm = (s) => String(s || "").toLowerCase().replace(/\.desktop$/, "");
  // A window belongs to an app when its app id is the entry's id, its StartupWMClass or the program it runs.
  // Omarchy's Terminal and Browser entries start whichever program is the default one, so their windows carry that program's id.
  const VIA = { "omarchy-terminal": /^(foot|footclient|kitty|alacritty|ghostty)$/, "omarchy-browser": /^(chromium|chrome|brave|firefox)/ };
  const owns = (a, w) => { const id = norm(w.appId); return !!id && (VIA[norm(a.id)]?.test(id) || id === norm(a.id) || id === norm(a.wmClass) || id === norm((a.exec || "").split(/\s+/)[0].split("/").pop())); };
  const closeMenu = () => { menu?.remove(); menu = null; };
  function openMenu(b, it) { closeMenu(); const rows = []; const pinnedNow = host.pinned().some((id) => norm(id) === norm(it.a.id));
    if (it.a.id && it.wins.length) rows.push([host.t("dock.newWindow", "New Window"), () => host.launch(it.a.id, it.a.name)]);
    if (it.a.id) rows.push([pinnedNow ? host.t("dock.removeFromDock", "Remove from Dock") : host.t("dock.keepInDock", "Keep in Dock"), () => { host.setPinned(pinnedNow ? host.pinned().filter((id) => norm(id) !== norm(it.a.id)) : [...host.pinned(), it.a.id]); draw(); }]);
    if (it.wins.length) rows.push([host.t("dock.quit", "Quit"), () => it.wins.forEach((w) => host.closeWindow(w.key))]);
    if (!rows.length) return; menu = document.createElement("div"); menu.className = "dockmenu";
    for (const [label, fn] of rows) { const r = document.createElement("div"); r.textContent = label; r.onclick = () => { closeMenu(); fn(); }; menu.append(r); }
    document.body.append(menu); const r = b.getBoundingClientRect(), d = el.getBoundingClientRect(); menu.style.left = Math.round((r.left + r.right) / 2 - menu.offsetWidth / 2) + "px"; menu.style.top = Math.round(d.top - 6 - menu.offsetHeight) + "px"; sync(); }
  // Only tiler notifications can take the shortcut. Catalog and icon maps
  // are replaced on reload. Explicit refresh/configure always redraw.
  let previous;
  function draw(fromTiler = false) {
    const apps = host.apps(), wins = host.windows(), items = [];
    const pins = host.pinned(), icons = host.iconMap?.(), ready = host.iconsRead?.();
    const label = host.t("dock.apps", "Apps");
    if (fromTiler && previous && icons && previous.icons === icons && previous.ready === ready &&
        previous.apps === apps && previous.label === label && previous.pins === pins &&
        previous.wins.length === wins.length && wins.every((w, i) => {
          const old = previous.wins[i];
          return w.key === old.key && w.appId === old.appId && w.title === old.title;
        })) return;
    previous = undefined;
    for (const id of pins) { const a = apps.find((x) => norm(x.id) === norm(id)); if (a) items.push({ a, wins: wins.filter((w) => owns(a, w)) }); }
    for (const w of wins) { if (items.some((i) => i.wins.includes(w))) continue; const a = apps.find((x) => owns(x, w)) || { id: "", name: w.title || w.appId, icon: w.appId }; let it = items.find((i) => i.a === a); if (!it) items.push((it = { a, wins: [], loose: true })); it.wins.push(w); }
    const grid = document.createElement("button"); grid.className = "apps"; grid.textContent = "\u{f003b}"; grid.onclick = () => host.appGrid(); host.hint?.(grid, label);
    el.replaceChildren(grid, ...items.map((it) => { const b = document.createElement("button"); b.className = it.wins.length ? "run" : ""; b.dataset.name = it.a.name || ""; host.hint?.(b, it.a.name);
      const u = host.iconUrl(it.a.icon); if (u) { const im = document.createElement("img"); im.src = u; im.alt = ""; im.draggable = false; b.append(im); } else { const s = document.createElement("span"); s.textContent = host.iconsRead?.() === false ? "" : (it.a.name || "?").slice(0, 1).toUpperCase(); b.append(s); }   // a letter only once the icons were read and this one is missing
      b.onclick = () => { if (it.wins.length) host.focus(it.wins[0].key); else if (it.a.id) host.launch(it.a.id, it.a.name); revealed = false; sync(); };
      b.oncontextmenu = (e) => { e.preventDefault(); openMenu(b, it); }; return b; }));
    previous = { apps, wins, icons, ready, pins, label };
  }
  // A finger has no pointer to rest on the bottom edge: on a touch screen a small grip shows there while the dock is tucked,
  // a touch on it (or on the edge) brings the dock up, and a touch anywhere else puts it back.
  const sync = () => { const occupied = host.occupied(), out = visibility === "off" ? false : visibility === "always" ? true : visibility === "hidden" ? revealed || !!menu : !occupied || revealed || !!menu;
    el.classList.toggle("glassy", background === "glassy" || (background !== "none" && (occupied || visibility === "always"))); el.classList.toggle("open", !host.fullscreen() && out); document.body.classList.toggle("occupied", occupied); document.body.classList.toggle("dockup", el.classList.contains("open")); };
  const touchy = () => matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0; document.body.classList.toggle("touch", touchy());
  addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse") return; document.body.classList.add("touch"); const grip = e.target.id === "dockgrip" || (e.clientY >= innerHeight - 14 && !e.target.closest?.("#touch-keys"));
    if (grip && !revealed) { e.preventDefault(); e.stopPropagation(); clearTimeout(hideTimer); revealed = true; draw(); sync(); } else if (revealed && !el.contains(e.target) && !menu?.contains(e.target)) { revealed = false; sync(); } }, true);
  const atEdge = (e) => { const side = document.body.dataset.dock; return side === "left" ? e.clientX <= 2 : side === "right" ? e.clientX >= innerWidth - 3 : e.clientY >= innerHeight - 3; };   // the edge the dock is tucked under
  addEventListener("pointermove", (e) => { if (e.buttons) return; if (atEdge(e)) { clearTimeout(hideTimer); if (!revealed) { revealed = true; sync(); } } else if (revealed && !el.contains(e.target) && !menu) { clearTimeout(hideTimer); hideTimer = setTimeout(() => { revealed = false; sync(); }, 350); } }, true);
  addEventListener("pointerdown", (e) => { if (menu && !menu.contains(e.target)) { closeMenu(); sync(); } }, true);
  el.addEventListener("pointerenter", () => clearTimeout(hideTimer)); el.addEventListener("pointerleave", () => { if (!menu) hideTimer = setTimeout(() => { revealed = false; sync(); }, 350); });
  return { show: () => { revealed = true; draw(); sync(); }, hide: () => { revealed = false; sync(); }, refresh: () => { draw(); sync(); }, refreshWindows: () => { draw(true); sync(); }, configure: (o) => { visibility = o.visibility || "first-app"; background = o.background || "auto"; if (visibility === "off") revealed = false; draw(); sync(); }, get opened() { return el.classList.contains("open"); } };
}

// Focus and geometry changes don't affect the workspace buttons.
export function workspaceBar(el, go) {
  let last;
  return (cur, occupied) => {
    if (last && cur === last.cur &&
        occupied.length === last.occ.size && occupied.every(n => last.occ.has(n))) return;
    const occ = new Set(occupied), show = new Set([1, 2, 3, 4, 5, cur, ...occ]);
    el.replaceChildren(...[...show].sort((a, b) => a - b).map((n) => {
      const b = document.createElement("button");
      b.textContent = n === cur ? "\u{f14fb}" : n === 10 ? "0" : n;
      b.className = (n === cur ? "cur " : "") + (occ.has(n) ? "occ" : "");
      b.onclick = () => go(n);
      return b;
    }));
    last = { cur, occ };
  };
}

// Cache just the current calendar day. A timezone or date change replaces it.
// Clock ticks and bar layout passes usually need only hours and minutes.
const two = n => String(n).padStart(2, "0");
const isoWeek = (d) => { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7)); return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7); };
let day;
export function qtDate(d, format) {
  const year = d.getFullYear(), month = d.getMonth(), date = d.getDate();
  if (!day || day.year !== year || day.month !== month || day.date !== date) {
    day = {year, month, date};
  }
  const hour = d.getHours(), use12 = /AP|ap/.test(format.replace(/'[^']*'/g, ""));
  const h = use12 ? hour % 12 || 12 : hour;
  return format.replace(/'([^']*)'|dddd|ddd|dd|d|MMMM|MMM|MM|M|yyyy|yy|HH|H|hh|h|mm|m|ss|s|ww|AP|ap/g, (token, literal) => {
    switch (token) {
      case "dddd": return day.weekday ??= d.toLocaleDateString("en", {weekday:"long"});
      case "ddd": return day.shortDay ??= d.toLocaleDateString("en", {weekday:"short"});
      case "MMMM": return day.monthName ??= d.toLocaleDateString("en", {month:"long"});
      case "MMM": return day.shortMonth ??= d.toLocaleDateString("en", {month:"short"});
      case "ww": return day.week ??= two(isoWeek(d));
      case "dd": return two(date);
      case "d": return date;
      case "MM": return two(month+1);
      case "M": return month+1;
      case "yyyy": return year;
      case "yy": return two(year%100);
      case "HH": return two(hour);
      case "H": return hour;
      case "hh": return two(h);
      case "h": return h;
      case "mm": return two(d.getMinutes());
      case "m": return d.getMinutes();
      case "ss": return two(d.getSeconds());
      case "s": return d.getSeconds();
      case "AP": return hour < 12 ? "AM" : "PM";
      case "ap": return hour < 12 ? "am" : "pm";
      default: return literal;
    }
  });
}
