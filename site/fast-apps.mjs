// Omarchy's app grid (SUPER+ALT+SPACE; shell/plugins/dock/AppGrid.qml), drawn by the page for fast.html.
// Omarchy's own and unchanged, read from the machine: shell/services/AppSearch.js (which apps match and
// in what order). The sizes and the keys follow AppGrid.qml. Not here: dragging an app to the dock,
// the right-click menu and uninstalling, which belong to the dock that fast mode does not have.
// host: { apps() -> [entry], iconUrl(name), launch(entry), version(id), textSize, restoreFocus(), takeFocus(), t(key) }
export function createAppGrid({ el, search: A, host }) {
  const S = { opened: false, filter: "", sel: 0, apps: [], armed: false };
  const base = host.textSize || 12, scale = Math.max(1 / 12, base / 12), sp = (px) => Math.max(1, Math.round(px * scale)), font = (m) => Math.max(1, Math.round(base * m)), lineH = (px) => Math.ceil(px * 1.32);
  const Z = { icon: Math.round(56 * scale), labelH: lineH(font(1)) * 2, versionH: lineH(font(0.833)), gutter: sp(4), pad: sp(8), md: sp(6), xs: sp(3), border: Math.max(1, sp(2)), margin: sp(18), header: Math.max(sp(36), font(1.333) + sp(6) * 2), headerGap: sp(10), screen: sp(40) };
  Z.cellW = Math.round(Z.icon * 2.2); Z.cellH = Z.pad * 2 + Z.icon + Z.md + Z.labelH + Z.xs + Z.versionH; Z.inset = Z.margin + Z.border;
  el.innerHTML = `<div class="card"><div class="inner"><div class="head"><span class="txt"></span></div><div class="gridbox"><div class="grid"></div><div class="none"></div></div></div></div>`;
  const $ = (s) => el.querySelector(s), card = $(".card"), grid = $(".grid"), box = $(".gridbox");
  for (const [k, v] of Object.entries({ icon: Z.icon, "cell-w": Z.cellW, "cell-h": Z.cellH, pad: Z.pad, md: Z.md, xs: Z.xs, gutter: Z.gutter, border: Z.border, margin: Z.margin, header: Z.header, "header-gap": Z.headerGap,
    "f-body": font(1), "f-caption": font(0.833), "f-heading": font(1.333), "f-title": font(1.167), "label-h": Z.labelH, "pad-x": sp(10) })) el.style.setProperty("--g-" + k, v + "px");
  let columns = 7;
  function layout() {
    // A small screen keeps a thin margin, and a narrow one narrows the cells so three apps still sit in a row.
    const W = el.clientWidth, H = el.clientHeight, mx = W < 700 ? sp(6) : Z.screen, my = H < 600 ? sp(6) : Z.screen, cardW = Math.min(W - mx * 2, 7 * Z.cellW + Z.inset * 2), room = cardW - Z.inset * 2; columns = Math.max(1, Math.floor(room / Z.cellW));
    let cw = Z.cellW; if (columns < 3) { columns = 3; cw = Math.max(Z.icon + Z.md * 2, Math.floor(room / 3)); if (cw * 3 > room) columns = Math.max(1, Math.floor(room / cw)); } el.style.setProperty("--g-cell-w", cw + "px");
    const cardH = Math.min(H - my * 2, Z.inset * 2 + Z.header + Z.headerGap + 4 * Z.cellH);
    Object.assign(card.style, { width: cardW + "px", height: cardH + "px" }); $(".inner").style.width = columns * cw + "px"; grid.style.gridTemplateColumns = `repeat(${columns}, ${cw}px)`;
  }
  let cursor;
  function paint() {
    const next = grid.children[S.sel];
    if (cursor !== next) {
      cursor?.classList.remove("cur");
      next?.classList.add("cur");
      cursor = next;
    }
    if (next) {
      const v = next.querySelector(".ver"), value = host.version(S.apps[S.sel]?.id) || "";
      if (v.textContent !== value) v.textContent = value;
    }
  }
  function reveal() { const c = grid.children[S.sel]; if (!c) return; const top = c.offsetTop, bot = top + c.offsetHeight; if (top < box.scrollTop) box.scrollTop = top; else if (bot > box.scrollTop + box.clientHeight) box.scrollTop = bot - box.clientHeight; }
  function draw() {
    $(".txt").textContent = S.filter || host.t("dock.searchApps", "Search apps…"); $(".txt").classList.toggle("ph", !S.filter);
    grid.replaceChildren(...S.apps.map((e, i) => { const c = document.createElement("div"); c.className = "cell"; c.dataset.i = i; const url = host.iconUrl(e.icon);
      const im = document.createElement(url ? "img" : "span"); im.className = "icon"; if (url) { im.src = url; im.alt = ""; im.draggable = false; }
      const lb = document.createElement("span"); lb.className = "label"; const tx = document.createElement("span"); tx.textContent = A.entryName(e); lb.append(tx); const ver = document.createElement("span"); ver.className = "ver"; c.append(im, lb, ver); return c; }));
    $(".none").textContent = S.apps.length ? "" : host.t("dock.noAppsMatch", "No apps match “%1”").replace("%1", S.filter); layout(); paint();
  }
  async function rebuild() { const values = await host.apps(); S.apps = A.sortedEntries(values, S.filter, null).map((r) => r.entry); S.sel = Math.max(0, Math.min(S.sel, S.apps.length - 1)); draw(); box.scrollTop = 0; }
  function open() { S.sel = 0; S.filter = ""; S.armed = false; S.opened = true; el.classList.add("open"); host.takeFocus(); rebuild(); }
  function close() { if (!S.opened) return; S.opened = false; el.classList.remove("open"); host.restoreFocus(); }
  const setFilter = (t) => { S.filter = t; S.sel = 0; rebuild(); };
  function select(delta) { if (!S.apps.length) return; S.sel = Math.max(0, Math.min(S.apps.length - 1, S.sel + delta)); paint(); reveal(); }
  function launch(i) { const e = S.apps[i]; if (!e) return; close(); host.launch(e); }
  function key(e) {
    const printable = e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.charCodeAt(0) >= 32;
    if (e.key === "Escape") { if (S.filter) setFilter(""); else close(); }
    else if (S.filter && !e.altKey && !e.metaKey && ((e.code === "KeyU" && e.ctrlKey && !e.shiftKey) || e.key === "Backspace")) setFilter(e.code === "KeyU" ? "" : e.ctrlKey ? S.filter.replace(/\s+$/, "").replace(/\S+$/, "") : S.filter.slice(0, -1));
    else if (e.key === "ArrowLeft") select(-1); else if (e.key === "ArrowRight") select(1); else if (e.key === "ArrowUp") select(-columns); else if (e.key === "ArrowDown") select(columns);
    else if (e.key === "Enter") launch(S.sel); else if (printable) setFilter(S.filter + e.key);
  }
  grid.addEventListener("pointermove", (e) => { if (!S.armed) { S.armed = true; return; } const c = e.target.closest(".cell"); if (c && +c.dataset.i !== S.sel) { S.sel = +c.dataset.i; paint(); } });
  grid.addEventListener("click", (e) => { const c = e.target.closest(".cell"); if (c) launch(+c.dataset.i); });
  el.addEventListener("pointerdown", (e) => { if (e.target === el) close(); });
  addEventListener("resize", () => { if (S.opened) layout(); });
  return { open, close, toggle: () => (S.opened ? close() : open()), key, paste: (t) => { if (S.opened && t) setFilter(S.filter + String(t).replace(/[\r\n]+/g, " ")); }, refreshVersion: () => { if (S.opened) paint(); }, refresh: () => { if (S.opened) rebuild(); }, get opened() { return S.opened; }, state: S, sizes: Z };
}
