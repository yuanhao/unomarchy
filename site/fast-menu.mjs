import { unavailable } from "./fast-unavailable.mjs";
// Omarchy's menu (SUPER+ALT+SPACE, SUPER+SPACE for apps), drawn by the page for fast.html.
// What is Omarchy's own and runs here unchanged, read from the machine at start:
//   - shell/plugins/menu/MenuModel.js: the rows, their order, visibility, search and ranking, the
//     guard script, the select/input options, the keybindings records;
//   - default/omarchy/omarchy-menu.jsonc and the user's extension file: the entries;
//   - default/i18n/<language>/menu.json: their names.
// What is written here follows shell/plugins/menu/Menu.qml function by function (same names), with
// the page's elements in place of Qt's. Sizes are Menu.qml's, through Omarchy's own scale (text size / 12).
//
// host: { sh(cmd) -> stdout (bash -lc in the machine), detach(cmd), launchApp(id, label), apps() -> [entry],
//         iconUrl(name) -> url | "", summon(id, payload) -> bool, restoreFocus(), textSize }
export function createMenu({ el, model: M, host, sources }) {
  const S = { opened: false, mode: "menu", items: {}, itemOrder: [], defaultMenuItems: [], userMenuItems: [], catalog: sources.catalog || {},
    when: {}, checked: {}, disabled: {}, activeMenu: "root", filter: "", sel: 0, cursorActive: false, altHeld: false, navStack: [],
    providersLoaded: {}, providerQueue: [], providerRunning: false, providerRevision: 0, rows: [], searchDivider: false, searchIndex: {},
    prompt: "", options: [], multiple: false, selected: [], onChange: [], changeKey: "", selectionFile: "", doneFile: "", requestActive: false, dmenuWidth: 300, dmenuMaxHeight: 0,
    kbEntries: [], kbOptions: [], kbLoaded: false, cardTop: -1, maxRowsHeight: -1, guardsRunning: false, guardsPending: false, settle: 0, pointerArmed: false, serial: 0 };
  const dmenuActive = () => S.mode === "select" || S.mode === "input" || S.mode === "keybindings";
  const scale = Math.max(1 / 12, (host.textSize || 12) / 12), sp = (px) => (px <= 0 ? 0 : Math.max(1, Math.round(px * scale))), font = (m) => Math.max(1, Math.round((host.textSize || 12) * m));
  const Z = { gapsOut: 5, margin: sp(18), header: Math.max(sp(34), font(1.167) + sp(6) * 2), spacing: sp(6), baseRow: Math.max(sp(50), font(1) + sp(12) * 2),
    detailRow: Math.max(sp(58), font(1) + font(0.833) + sp(12) * 2), rowSpacing: sp(3), divider: sp(17), border: Math.max(1, sp(2)) };
  Z.rowPeek = Math.round(Z.baseRow * 0.55);
  const T = { "menu.inputPrompt": "Input", "menu.selectPrompt": "Select", "common.apply": "Apply", "menu.nothingHere": "Nothing here", "common.noMatchesFor": "No matches for %1",
    "menu.powerProfilePowerSaver": "Power Saver", "menu.powerProfileBalanced": "Balanced", "menu.powerProfilePerformance": "Performance", ...(sources.strings || {}) };
  const t = (k) => T[k] || k, q = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
  const WIDE = { "trigger.capture.screenrecord": true, "appearance.font": true, "update.kernel": true };

  // ---- elements ----
  el.innerHTML = `<div class="card"><div class="head"><button class="back" tabindex="-1">←</button><div class="input"><span class="ph"></span><span class="txt"></span></div></div>
    <div class="rows"><div class="scroll"><div class="list"></div></div><div class="fade top"></div><div class="fade bot"></div><div class="empty"><div class="g">󰈉</div><div class="m"></div></div></div></div>`;
  const $ = (s) => el.querySelector(s), card = $(".card"), list = $(".list"), rowsOuter = $(".rows"), rowsBox = $(".scroll");
  for (const [k, v] of Object.entries({ margin: Z.margin, header: Z.header, spacing: Z.spacing, border: Z.border, "f-heading": font(1.333), "f-small": font(0.917), "f-icon": font(1.5), "f-title": font(1.167), "f-display": font(2.333),
    "icon-w": sp(36), "icon-l": sp(8), "label-l": sp(6), "noicon-l": sp(18), "col-gap": sp(3), "trail-w": sp(14), "div-inset": sp(4), fade: sp(28), "back-gap": sp(4) })) el.style.setProperty("--m-" + k, v + "px");

  // ---- Menu.qml, by function ----
  const item = (id) => (id && Object.prototype.hasOwnProperty.call(S.items, id) ? S.items[id] : null);
  const isSnapshotRow = (id) => !!item(id)?.snapshotTitle;
  const showsDetail = (id, detail) => !!detail && (!!S.filter || dmenuActive() || isSnapshotRow(id) || (!dmenuActive() && !!unavailable(id)));
  // A row that cannot work on this page stays listed, dim, with the reason under it (fast-unavailable.mjs).
  const markUnavailable = (rows) => { for (const r of rows) { const why = unavailable(r.itemId); if (why) { r.disabled = true; r.detail = why; } } return rows; };
  const rowHeight = (id, detail) => (showsDetail(id, detail) ? Z.detailRow : Z.baseRow);
  const panelH = () => el.clientHeight;
  function availableRowsHeight() {
    const top = S.cardTop >= 0 ? S.cardTop : Z.gapsOut; let a = panelH() - top - Z.gapsOut - Z.margin * 2 - Z.header - Z.spacing;
    if (S.maxRowsHeight >= 0) a = Math.min(a, S.maxRowsHeight); return Math.min(a, Math.round(panelH() * 0.7));
  }
  function foldedListHeight(totals, available) {
    const n = totals.length; if (!n) return Z.baseRow; if (totals[n - 1] <= available) return totals[n - 1];
    let full = 0; while (full < n && totals[full] <= available) full++;
    while (full > 1 && totals[full - 1] + Z.rowSpacing + Z.rowPeek > available) full--;
    return full < 1 ? Math.max(available, Z.baseRow) : totals[full - 1] + Z.rowSpacing + Z.rowPeek;
  }
  function rowListHeight() {
    if (S.mode === "input") return 0; const rows = S.rows; if (!rows.length) return Z.baseRow;
    let available = availableRowsHeight(); if (dmenuActive() && S.dmenuMaxHeight > 0) available = Math.min(available, sp(S.dmenuMaxHeight));
    const totals = []; let total = 0, prev = "";
    rows.forEach((r, i) => { if (i > 0) total += Z.rowSpacing; if (!dmenuActive() && r.section === "drilldown" && prev !== "drilldown") total += Z.divider; total += rowHeight(r.itemId, r.detail); prev = r.section; totals.push(total); });
    return foldedListHeight(totals, available);
  }
  const cardWidth = () => Math.min(dmenuActive() ? sp(S.dmenuWidth) : WIDE[S.activeMenu] ? sp(520) : sp(300), el.clientWidth - Z.gapsOut * 2);
  function layout() {
    const rowsH = rowListHeight(), h = Math.min(Z.margin * 2 + Z.header + (S.mode === "input" ? 0 : Z.spacing + rowsH), panelH() - Z.gapsOut * 2);
    const top = S.cardTop >= 0 ? S.cardTop : Math.max(Z.gapsOut, Math.round((panelH() - h) / 2));
    S.visibleRowsHeight = rowsH; S.effectiveCardTop = top;
    Object.assign(card.style, { width: cardWidth() + "px", height: Math.min(h, panelH() - Z.gapsOut - top) + "px", top: top + "px" }); rowsOuter.style.height = rowsH + "px"; rowsOuter.style.display = S.mode === "input" ? "none" : "";
  }
  function freezeCardTop() { if (S.mode === "keybindings" && !S.kbLoaded) return; if (S.opened && S.cardTop < 0) { S.cardTop = S.effectiveCardTop; S.maxRowsHeight = S.visibleRowsHeight; } }

  function rebuildItemsFromSources(skipGuards) {
    const merged = M.mergeMenuSources(M.applyTranslations(S.defaultMenuItems, S.catalog), S.userMenuItems, S.catalog.root && S.catalog.root.label);
    S.providerRevision++; S.providersLoaded = {}; S.providerQueue = []; S.items = merged.items; S.itemOrder = merged.itemOrder;
    if (!skipGuards) evaluateGuards();
    if (S.opened) { rebuildDisplay(); if (!dmenuActive()) { if (S.filter.trim()) loadProvidersForSearch(); else loadProviderForMenu(S.activeMenu); } }
  }
  const providers = {
    fonts: { script: "current=$(omarchy-font-current 2>/dev/null); omarchy-font-list 2>/dev/null | while read -r f; do [[ -z $f ]] && continue; printf '%s\\t%s\\t%s\\n' \"$f\" \"$f\" \"$current\"; done", icon: "", volatile: true, actionFor: (v) => "omarchy-font-set " + q(v) },
    "power-profiles": { script: "current=$(powerprofilesctl get 2>/dev/null); omarchy-powerprofiles-list 2>/dev/null | while read -r p; do [[ -z $p ]] && continue; printf '%s\\t%s\\t%s\\n' \"$p\" \"$p\" \"$current\"; done", icon: "\u{f040b}",
      labelFor: (v) => (v === "power-saver" ? t("menu.powerProfilePowerSaver") : v === "balanced" ? t("menu.powerProfileBalanced") : v === "performance" ? t("menu.powerProfilePerformance") : v), actionFor: (v) => "omarchy-powerprofiles-set autodetect " + q(v) },
    kernels: { script: "current=$(omarchy-kernel get 2>/dev/null); omarchy-kernel list 2>/dev/null | while read -r k; do [[ -z $k ]] && continue; printf '%s\\t%s\\t%s\\n' \"$k\" \"$k\" \"$current\"; done", icon: "", volatile: true, actionFor: (v) => "omarchy-kernel set " + q(v) },
    snapshots: { script: "[[ $(omarchy-boot-backend) == systemd-boot ]] || exit 0; omarchy-snapshot list 2>/dev/null | while IFS=$'\\t' read -r n title; do [[ -z $n ]] && continue; printf '%s\\t%s\\t\\n' \"$title\" \"$n\"; done", icon: "\u{f006f}", volatile: true,
      actionFor: (v) => "omarchy-launch-floating-terminal-with-presentation omarchy-snapshot boot " + q(v) },
    languages: { script: "current=$(omarchy-language 2>/dev/null); omarchy-language list 2>/dev/null | while IFS=$'\\t' read -r name code english; do [[ -z $code ]] && continue; printf '%s\\t%s\\t%s\\t%s\\n' \"$name\" \"$code\" \"$current\" \"$english\"; done", icon: "", volatile: true, actionFor: (v) => "omarchy-language " + q(v) },
  };
  async function mergeAppRows() {
    const rows = await host.apps(), appRows = [];
    for (const e of rows) { if (!e.id) continue; const sub = String(e.genericName || "");
      appRows.push({ id: "apps." + e.id, parent: "apps", kind: "app", icon: "", appIcon: String(e.icon || ""), appId: e.id, label: String(e.name || e.id), title: "", target: "", description: sub, action: "", provider: "",
        aliases: (sub ? [sub] : []).concat(e.keywords || []), searchTerms: [], when: "", checked: "", disabled: "", order: 0 }); }
    const merged = M.mergeAppRows(S.items, S.itemOrder, appRows); S.items = merged.items; S.itemOrder = merged.itemOrder; if (S.opened) rebuildDisplay();
  }
  async function startProviderForMenu(id) {
    const entry = item(id); if (!entry || !entry.provider || S.providersLoaded[id]) return;
    if (entry.provider === "apps") { S.providersLoaded[id] = true; return mergeAppRows(); }
    const spec = providers[entry.provider]; if (!spec) return;
    S.providersLoaded[id] = true; S.providerRunning = true; const revision = S.providerRevision, key = entry.provider; let out = "";
    try { out = await host.sh(spec.script); } catch {}
    S.providerRunning = false; if (revision === S.providerRevision) mergeProviderRows(out, id, key); startNextProvider();
  }
  function mergeProviderRows(rows, menuId, key) {
    const spec = providers[key]; if (!spec) return; const out = [], taken = {};
    for (const raw of String(rows || "").split("\n")) { const line = raw.trim(); if (!line) continue; const parts = line.split("\t"), rawLabel = parts[0] || "";
      const tp = key === "snapshots" ? M.snapshotTitleParts(rawLabel) : [rawLabel, ""], label = spec.labelFor ? spec.labelFor(tp[0]) : tp[0], value = parts[1] || parts[0] || "", current = parts[2] || ""; if (!label) continue;
      let rowId = menuId + "." + M.slugify(value); while (taken[rowId]) rowId += "-"; taken[rowId] = true;
      out.push({ id: rowId, parent: menuId, kind: "action", icon: value === current ? "✓" : spec.icon || "", label, title: "", target: "", description: tp[1], snapshotTitle: key === "snapshots" ? rawLabel : "", action: spec.actionFor(value), provider: "", aliases: [],
        searchTerms: (parts[3] ? [parts[3]] : []).concat(label !== rawLabel ? [rawLabel] : []), when: "", checked: "", disabled: "", order: 0 }); }
    const merged = M.swapProviderRows(S.items, S.itemOrder, menuId, out); S.items = merged.items; S.itemOrder = merged.itemOrder; if (S.opened) rebuildDisplay();
  }
  function startNextProvider() { if (S.providerRunning) return; while (S.providerQueue.length) { const id = S.providerQueue.shift(), e = item(id); if (!e || !e.provider || S.providersLoaded[id]) continue; startProviderForMenu(id); return; } }
  function invalidateVolatileProvider(id) { const e = item(id), spec = e && e.provider ? providers[e.provider] : null; if (spec && spec.volatile) S.providersLoaded[id] = false; }
  function loadProviderForMenu(id) {
    const e = item(id); if (!e || !e.provider || S.providersLoaded[id]) return;
    if (e.provider === "apps") return void startProviderForMenu(id);
    if (S.providerRunning) { if (!S.providerQueue.includes(id)) S.providerQueue.push(id); return; }
    startProviderForMenu(id);
  }
  function loadProvidersForSearch() {
    const active = item(S.activeMenu) ? S.activeMenu : "root";
    for (const id of S.itemOrder) { const e = item(id); if (!e || !e.provider || S.providersLoaded[e.id]) continue;
      if (active !== "root" && e.id !== active && !M.isDescendantOf(S.items, e.id, active)) continue; if (!isVisible(e)) continue; loadProviderForMenu(e.id); }
  }
  const isVisible = (e) => M.isVisible(S.items, S.itemOrder, S.when, e);
  const displayRow = (e, detail, score, section) => M.displayRow(S.items, S.itemOrder, S.checked, S.disabled, e, detail, score, section);
  const rowSelectable = (i) => i >= 0 && i < S.rows.length && !S.rows[i].disabled;
  function nextSelectable(from, direction) { const n = S.rows.length; if (!n) return -1; const step = direction < 0 ? -1 : 1; let i = ((from % n) + n) % n;
    for (let k = 0; k < n; k++) { if (rowSelectable(i)) return i; i = (i + step + n) % n; } return -1; }
  function settleCursor() { const target = nextSelectable(S.sel, 1); S.sel = target >= 0 ? target : 0; S.cursorActive = target >= 0; }

  function rebuildDmenuDisplay() {
    S.searchDivider = false; if (S.mode === "input") { S.rows = []; return draw(); }
    const rows = [];
    if (S.multiple && !S.onChange.length) rows.push({ itemId: "dmenu.apply", disabled: false, kind: "dmenu", icon: "", iconFont: "", appIcon: "", appId: "", label: t("common.apply"), target: "", detail: `${S.selected.length} selected`, path: "", childCount: 0, action: "", provider: "", score: -1, section: "" });
    const query = S.filter.trim().toLowerCase();
    S.options.forEach((opt, i) => { const parts = String(opt || "").split("\t"), icon = parts.length > 1 ? parts.shift() : "", label = parts.shift() || "", detail = parts.join("\t");
      if (query && !label.toLowerCase().includes(query) && !detail.toLowerCase().includes(query)) return;
      rows.push({ itemId: "dmenu." + i, disabled: false, kind: "dmenu", icon: S.multiple ? (S.selected.includes(M.dmenuValue(opt)) ? "✓" : "○") : icon, iconFont: "", appIcon: "", appId: "", label, target: "", detail, path: "", childCount: 0, action: "", provider: "", score: i, section: "" }); });
    S.rows = rows; S.sel = Math.max(0, Math.min(S.sel, rows.length - 1)); draw();
  }
  function rebuildDisplay() {
    clearTimeout(S.settle); S.settle = 0;
    if (dmenuActive()) return rebuildDmenuDisplay();
    const active = item(S.activeMenu) ? S.activeMenu : "root"; S.activeMenu = active; let rows = []; const query = S.filter.trim(); S.searchDivider = false;
    if (query) {
      const current = [], drill = [], items = S.items, order = S.itemOrder, indexed = typeof M.searchIndex === "function";   // searchIndex: unomarchy's patch; stock Omarchy has none
      if (indexed && (S.searchIndex.items !== items || S.searchIndex.itemOrder !== order)) S.searchIndex = M.searchIndex(items, order);
      const index = S.searchIndex;
      for (const id of order) { const e = items[id]; if (!e || e.id === "root") continue; if (!M.isDescendantOf(items, e.id, active)) continue;
        let row;
        if (indexed) { const name = M.indexedName(index, e), shown = M.indexedVisible(index, S.when, e) && !M.isDisabled(S.disabled, e); if (!M.matchesQuery(e, query, shown, name)) continue;
          row = M.displayRow(items, order, S.checked, S.disabled, e, isSnapshotRow(e.id) && e.description ? e.description : M.parentPathFor(items, e.id), M.searchScore(items, e, query, name), "", index.counts); }
        else { if (!M.matchesQuery(e, query, isVisible(e) && !M.isDisabled(S.disabled, e))) continue; row = displayRow(e, isSnapshotRow(e.id) && e.description ? e.description : M.parentPathFor(items, e.id), M.searchScore(items, e, query), ""); }
        (e.parent === active ? current : drill).push(row); }
      const bySearch = (a, b) => (a.score !== b.score ? a.score - b.score : a.path.localeCompare(b.path)); current.sort(bySearch); drill.sort(bySearch);
      S.searchDivider = current.length > 0 && drill.length > 0; if (S.searchDivider) for (const r of drill) r.section = "drilldown";
      rows = current.concat(drill);
    } else {
      const alt = M.altVariantIds(S.items, S.itemOrder);
      for (const id of S.itemOrder) { const c = item(id); if (!c || c.parent !== active || alt[c.id] || !isVisible(c)) continue; rows.push(displayRow(c, c.description, c.order)); }
      if (active === "apps") rows.sort((a, b) => { const x = String(a.label || "").toLowerCase(), y = String(b.label || "").toLowerCase(); return x < y ? -1 : x > y ? 1 : String(a.itemId) < String(b.itemId) ? -1 : String(a.itemId) > String(b.itemId) ? 1 : 0; });
    }
    S.rows = markUnavailable(rows); settleCursor(); draw();
  }
  function revealCursor() {
    const rowEl = rowNodes[S.sel]; if (!rowEl) return;
    const y = rowEl.offsetTop, h = rowEl.offsetHeight, reach = Z.rowPeek + Z.rowSpacing, max = Math.max(0, list.scrollHeight - rowsBox.clientHeight); let top = rowsBox.scrollTop;
    if (y < top) top = y; else if (y + h > top + rowsBox.clientHeight) top = y + h - rowsBox.clientHeight;
    if (S.sel < S.rows.length - 1) { const over = y + h + reach - (top + rowsBox.clientHeight); if (over > 0) top = Math.min(top + over, max); }
    if (S.sel > 0) { const under = top - (y - reach); if (under > 0) top = Math.max(top - under, 0); }
    rowsBox.scrollTop = top; fades();
  }
  function select(delta) { settleFilter(); if (!S.rows.length) return; S.pointerArmed = false; const from = S.cursorActive ? S.sel + delta : delta < 0 ? S.rows.length - 1 : 0, target = nextSelectable(from, delta); if (target < 0) return;
    S.cursorActive = true; S.sel = target; paintCursor(); revealCursor(); }
  function setFilter(next) {
    freezeCardTop(); S.filter = next; S.sel = 0; S.cursorActive = S.mode !== "input"; S.pointerArmed = false; if (!dmenuActive() && S.filter.trim()) loadProvidersForSearch(); head();
    // As in unomarchy's patch of Menu.qml: one rebuild for the keys that are already waiting.
    if (!dmenuActive() && S.opened) { clearTimeout(S.settle); S.settle = setTimeout(rebuildDisplay, 0); } else rebuildDisplay();
  }
  const settleFilter = () => { if (S.settle) rebuildDisplay(); };
  function setActiveMenu(id, pushHistory) {
    freezeCardTop(); if (!item(id)) id = "root"; if (pushHistory && id !== S.activeMenu) S.navStack.push(S.activeMenu);
    S.activeMenu = id; S.filter = ""; S.sel = 0; S.cursorActive = true; S.pointerArmed = false; rebuildDisplay(); invalidateVolatileProvider(id); loadProviderForMenu(id);
  }
  function goBack() { if (S.activeMenu === "root") return false; if (S.navStack.length) { setActiveMenu(S.navStack.pop(), false); return true; }
    const a = item(S.activeMenu); setActiveMenu(a && a.parent ? a.parent : "root", false); return true; }
  function activateIndex(index) {
    settleFilter();
    if (dmenuActive()) {
      if (S.mode === "input") return applyDmenuSelection(S.filter); if (index < 0 || index >= S.rows.length) return; const picked = S.rows[index];
      if (S.mode === "keybindings") { const kb = S.kbEntries[Number(picked.itemId.substring(6))]; hide(); if (kb && kb.dispatcher) host.detach(`exec omarchy-menu-keybindings --dispatch ${q(kb.dispatcher)} ${q(kb.arg)}`); return; }
      if (S.multiple) {
        if (picked.itemId === "dmenu.apply") return applyDmenuSelection(JSON.stringify(M.dmenuSelections(S.options, S.selected)));
        const value = M.dmenuValue(S.options[Number(picked.itemId.substring(6))]), selected = M.toggleDmenuSelection(S.selected, value);
        if (S.onChange.length) { const chosen = M.dmenuSelections(S.options, selected, true), serial = S.serial; S.selected = chosen; rebuildDisplay();
          host.sh(S.onChange.concat([JSON.stringify(chosen)]).map(q).join(" ")).then((out) => { if (serial !== S.serial) return; try { const a = JSON.parse(out.trim().split("\n").pop()); if (Array.isArray(a)) { S.selected = M.dmenuSelections(S.options, a, true); rebuildDisplay(); } } catch {} }, () => {}); }
        else { S.selected = selected; rebuildDisplay(); }
      } else applyDmenuSelection(picked.detail ? picked.label + "\t" + picked.detail : picked.label);
      return;
    }
    if (!rowSelectable(index)) return; const row = S.rows[index];
    if (row.kind === "menu" || row.kind === "link") setActiveMenu(row.target || row.itemId, true);
    else if (row.kind === "app") { hide(); host.launchApp(row.appId, row.label); }
    else { const v = S.altHeld ? M.altVariant(S.items, S.when, S.disabled, item(row.itemId)) : null; if (v) applySelected(v.id, v.action); else applySelected(row.itemId, row.action); }
  }
  function finishRequest(selection) {
    if (!S.requestActive || !S.doneFile) return; const sel = S.selectionFile, done = S.doneFile; S.requestActive = false; S.selectionFile = S.doneFile = "";
    host.sh(selection === null || selection === undefined ? `: > ${q(done)}` : `printf '%s\\n' ${q(selection)} > ${q(sel)}; : > ${q(done)}`).catch(() => {});
  }
  function runAction(action) { const command = String(action || ""); if (!command) return; const summon = M.summonAction(command);
    if (summon) { if (summon.id === "omarchy.menu") return open(summon.payload); if (host.summon(summon.id, summon.payload)) return; }
    host.detach(command); }
  function hide() { S.opened = false; S.filter = ""; S.cardTop = -1; S.maxRowsHeight = -1; clearTimeout(S.settle); S.settle = 0; el.classList.remove("open"); host.restoreFocus(); }
  function applyDmenuSelection(value) { finishRequest(value); hide(); }
  function applySelected(id, action) { if (!id) return cancel(); hide(); runAction(action); }
  function cancel() { if (dmenuActive()) finishRequest(null); S.altHeld = false; hide(); }
  function show() { S.opened = true; S.serial++; el.classList.add("open"); host.takeFocus?.(); }
  function openExistingMenu(initial) {
    S.altHeld = false; S.mode = "menu"; S.requestActive = false; S.selectionFile = S.doneFile = ""; S.activeMenu = item(initial) ? initial : "root"; S.navStack = []; S.filter = ""; S.sel = 0; S.cursorActive = true; S.pointerArmed = false;
    S.cardTop = -1; S.maxRowsHeight = -1; evaluateGuards(); show(); rebuildDisplay(); invalidateVolatileProvider(S.activeMenu); loadProviderForMenu(S.activeMenu);
  }
  function openDmenu(p) {
    if (dmenuActive() && S.requestActive) finishRequest(null);   // a waiting request is answered before another takes the menu
    S.mode = p.mode === "input" ? "input" : "select"; S.prompt = String(p.prompt || (S.mode === "input" ? t("menu.inputPrompt") : t("menu.selectPrompt"))); S.options = Array.isArray(p.options) ? p.options : [];
    S.multiple = S.mode === "select" && p.multiple === true; S.onChange = S.multiple && Array.isArray(p.onChange) && p.onChange.every((a) => typeof a === "string") ? p.onChange : [];
    S.changeKey = String(p.changeKey || JSON.stringify(S.onChange)); S.selected = M.dmenuSelections(S.options, Array.isArray(p.selected) ? p.selected : [], S.onChange.length > 0);
    S.selectionFile = String(p.selectionFile || ""); S.doneFile = String(p.doneFile || ""); S.requestActive = !!S.doneFile; S.dmenuWidth = Math.max(1, Number(p.width || 300)); S.dmenuMaxHeight = Math.max(0, Number(p.maxHeight || 0));
    S.activeMenu = "root"; S.navStack = []; S.filter = ""; S.sel = 0; S.cursorActive = S.mode !== "input"; S.pointerArmed = false; S.cardTop = -1; S.maxRowsHeight = -1; show(); rebuildDisplay();
  }
  async function refreshKeybindings() { try { const parsed = M.parseKeybindingsRecords(await host.sh("omarchy-menu-keybindings --records")); if (parsed && parsed.entries) { S.kbEntries = parsed.entries; S.kbOptions = parsed.options; } } catch {}
    S.kbLoaded = true; if (S.opened && S.mode === "keybindings") { S.cardTop = -1; S.maxRowsHeight = -1; S.options = S.kbOptions; rebuildDisplay(); } }
  function openKeybindings() {
    S.altHeld = false; S.mode = "keybindings"; const e = item("learn.keybindings"); S.prompt = e && e.label ? e.label : "Keybindings"; S.options = S.kbOptions; S.multiple = false; S.onChange = []; S.selected = []; S.selectionFile = S.doneFile = ""; S.requestActive = false;
    S.dmenuWidth = 800; S.dmenuMaxHeight = 500; S.activeMenu = "root"; S.navStack = []; S.filter = ""; S.sel = 0; S.cursorActive = true; S.cardTop = -1; S.maxRowsHeight = -1; show(); rebuildDisplay(); refreshKeybindings();
  }
  function openRoute(initial) {
    let id = M.resolveRoute(S.items, S.itemOrder, initial); const e = S.items[id];
    if (e && e.kind === "action" && e.action) { if (S.opened) cancel(); runAction(e.action); return "ok"; }
    if (e && e.kind === "link" && e.target) id = e.target; openExistingMenu(id); return "ok";
  }
  function open(payloadJson) {
    let p = {}; try { p = typeof payloadJson === "string" ? JSON.parse(payloadJson || "{}") : payloadJson || {}; } catch {}
    if (p.mode === "keybindings") openKeybindings(); else if (p.mode === "select" || p.mode === "input") openDmenu(p); else openRoute(p.initialMenu || p.menu || "root");
  }
  async function evaluateGuards() {
    if (S.guardsRunning) { S.guardsPending = true; return; } S.guardsPending = false;
    const script = M.guardScript(S.items); if (!script) { S.when = {}; S.checked = {}; S.disabled = {}; return; }
    S.guardsRunning = true; let out = null; try { out = await host.sh(script, true); } catch {} S.guardsRunning = false;
    if (out !== null) { const w = {}, c = {}, d = {};
      for (const raw of out.split("\n")) { const line = raw.trim(); if (!line) continue; const colon = line.lastIndexOf(":"); if (colon < 0) continue; const value = line.substring(colon + 1) === "1", rest = line.substring(0, colon), at = rest.lastIndexOf(":"); if (at < 0) continue;
        const id = rest.substring(0, at), tag = rest.substring(at + 1); if (tag === "w") w[id] = value; else if (tag === "c") c[id] = value; else if (tag === "d") d[id] = value; }
      S.when = w; S.checked = c; S.disabled = d; S.guardRuns = (S.guardRuns || 0) + 1; if (S.opened) rebuildDisplay(); }
    if (S.guardsPending) evaluateGuards();
  }

  // ---- drawing ----
  function head() {
    const active = item(S.activeMenu); $(".back").style.display = !dmenuActive() && S.activeMenu !== "root" ? "" : "none";
    $(".txt").textContent = S.filter; $(".ph").textContent = S.filter ? "" : (dmenuActive() ? S.prompt : active ? active.title || active.label : "Go") + "…";
  }
  function fades() { const max = list.scrollHeight - rowsBox.clientHeight, f = Math.min(sp(28), rowsBox.clientHeight / 2) || 1; $(".fade.top").style.opacity = max > 0 ? Math.max(0, Math.min(1, rowsBox.scrollTop / f)) : 0; $(".fade.bot").style.opacity = max > 0 ? Math.max(0, Math.min(1, (max - rowsBox.scrollTop) / f)) : 0; }
  // The list also contains section dividers, so DOM child indices differ.
  const rowNodes = [];
  let cursor;
  function paintCursor() {
    const next = S.cursorActive ? rowNodes[S.sel] : null;
    if (cursor === next) return;
    cursor?.classList.remove("cur");
    next?.classList.add("cur");
    cursor = next;
  }
  function draw() {
    rowNodes.length = 0;
    cursor = null;
    head(); const frag = document.createDocumentFragment(); let prev = "";
    S.rows.forEach((r, i) => {
      if (!dmenuActive() && r.section === "drilldown" && prev !== "drilldown") { const d = document.createElement("div"); d.className = "divider"; d.style.height = Z.divider + "px"; frag.append(d); } prev = r.section;
      const row = document.createElement("div"), isApp = r.kind === "app", hasIcon = (r.icon || "").length > 0 || isApp, detail = showsDetail(r.itemId, r.detail);
      rowNodes.push(row);
      row.className = "row" + (r.disabled ? " off" : "") + (hasIcon ? "" : " noicon") + (detail ? " det" : "") + (isSnapshotRow(r.itemId) ? " snap" : ""); row.dataset.i = i; row.style.height = rowHeight(r.itemId, r.detail) + "px"; if (i > 0) row.style.marginTop = Z.rowSpacing + "px";
      if (hasIcon) { const ic = document.createElement("span"); ic.className = "ic";
        if (isApp) { const url = host.iconUrl(r.appIcon); if (url) { const im = document.createElement("img"); im.src = url; im.alt = ""; ic.append(im); } } else { ic.textContent = r.icon; if (r.iconFont) ic.style.fontFamily = `"${r.iconFont}"`; }
        row.append(ic); }
      const col = document.createElement("span"); col.className = "col"; const lb = document.createElement("span"); lb.className = "lb"; lb.textContent = r.label; col.append(lb);
      if (detail) { const dt = document.createElement("span"); dt.className = "dt"; dt.textContent = r.detail; col.append(dt); }
      const tr = document.createElement("span"); tr.className = "tr"; tr.textContent = r.kind === "menu" || r.kind === "link" ? "›" : ""; row.append(col, tr); frag.append(row); });
    list.replaceChildren(frag); $(".empty").style.display = S.rows.length === 0 && S.mode !== "input" && !(S.mode === "keybindings" && !S.kbLoaded) ? "" : "none";
    $(".empty .m").textContent = S.filter ? t("common.noMatchesFor").replace("%1", S.filter) : t("menu.nothingHere");
    layout(); paintCursor(); rowsBox.scrollTop = 0; revealCursor(); fades();
  }
  // ---- pointer and keys ----
  rowsBox.addEventListener("scroll", fades);
  list.addEventListener("pointermove", (e) => { if (!S.pointerArmed) { S.pointerArmed = true; return; } const r = e.target.closest(".row"); if (!r) return; const i = +r.dataset.i; if (!rowSelectable(i) || (S.cursorActive && S.sel === i)) return; S.cursorActive = true; S.sel = i; paintCursor(); });
  list.addEventListener("click", (e) => { const r = e.target.closest(".row"); if (!r) return; const i = +r.dataset.i; if (S.rows[i]?.disabled) return; S.altHeld = e.altKey; S.cursorActive = true; S.sel = i; activateIndex(i); });
  $(".back").addEventListener("click", (e) => { e.stopPropagation(); goBack(); });
  card.addEventListener("contextmenu", (e) => { e.preventDefault(); goBack(); });
  el.addEventListener("pointerdown", (e) => { if (e.target === el) cancel(); });
  addEventListener("resize", () => { if (S.opened) layout(); });
  // Menu.qml's Keys.onPressed. altIsSuper: the page uses Alt as SUPER, so Alt held here is not Omarchy's Alt.
  function key(e) {
    S.altHeld = host.altHeld ? host.altHeld(e) : e.altKey;
    const printable = e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey;
    if (!printable || e.key === "Enter" || e.key === "Tab") settleFilter();
    if (e.key === "Escape") { if (S.filter) setFilter(""); else cancel(); }
    else if (S.filter && !e.altKey && !e.metaKey && ((e.code === "KeyU" && e.ctrlKey && !e.shiftKey) || e.key === "Backspace")) setFilter(e.code === "KeyU" ? "" : e.ctrlKey ? S.filter.replace(/\s+$/, "").replace(/\S+$/, "") : S.filter.slice(0, -1));
    else if ((e.key === "Backspace" || e.key === "ArrowLeft") && !S.filter) goBack();
    else if (e.key === "ArrowUp") select(-1); else if (e.key === "ArrowDown") select(1); else if (e.key === "PageUp") select(-6); else if (e.key === "PageDown") select(6);
    else if (e.key === "Enter" || e.key === "ArrowRight") { if (dmenuActive()) { if (S.mode === "input") applyDmenuSelection(S.filter); else if (S.rows.length) activateIndex(S.cursorActive ? S.sel : 0); } else if (S.cursorActive) activateIndex(S.sel); else { settleCursor(); paintCursor(); } }
    else if (printable) setFilter(S.filter + e.key);
  }
  function keyup(e) { if (e.key === "Alt") S.altHeld = false; }
  function paste(text) { if (S.opened && text) setFilter(S.filter + String(text).replace(/[\r\n]+/g, " ")); }

  function loadSources({ defaults, user, catalog }) { if (defaults !== undefined) S.defaultMenuItems = M.keepMenuRows(S.defaultMenuItems, defaults, true); if (user !== undefined) S.userMenuItems = user ? M.keepMenuRows(S.userMenuItems, user, false) : []; if (catalog) S.catalog = catalog; rebuildItemsFromSources(); }
  loadSources(sources);
  return { open, toggle: (payload) => (S.opened && !dmenuActive() ? cancel() : open(payload)), close: cancel, key, keyup, paste, loadSources, refreshApps: () => { if (S.providersLoaded.apps) mergeAppRows(); }, evaluateGuards,
    get opened() { return S.opened; }, state: S, sizes: Z };
}

// MenuModel.js is a QML script: a list of functions. Here they become one object.
export function loadModel(source) {
  const names = [...source.matchAll(/^function\s+([A-Za-z_$][\w$]*)\s*\(/gm)].map((m) => m[1]);
  return new Function(`${source.replace(/^\.pragma\s.*$|^\.import\s.*$/gm, "")}\nreturn { ${names.join(", ")} };`)();
}
