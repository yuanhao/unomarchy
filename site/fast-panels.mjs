// The panels that drop from Omarchy's bar, drawn by the page: calendar, world clock, weather, agents, audio,
// network and display. The numbers a panel shows come from Omarchy's own models (the Model.js files of its
// shell plugins, read from the machine and run here) and from Omarchy's own commands in the machine; the
// layout is measured from Omarchy's panels at the same text size. Sizes below are for the 12px base and are
// multiplied by --s (the text size over 12), as Style.space() does.

const CSS = `
#pop { position: absolute; top: calc(var(--bar) + var(--sp4)); box-sizing: border-box; display: none; z-index: 8; border: 2px solid var(--accent); background: var(--background); color: var(--foreground);
  padding: calc(16px * var(--k)); font-size: var(--f-body); user-select: none; --k: calc(var(--s) / 1.1667); }
#pop.open { display: block; }
#pop .col { display: flex; flex-direction: column; gap: var(--gap); }
#pop .sep { height: 1px; background: color-mix(in srgb, var(--foreground) 12%, transparent); }
#pop.ty { display: none; } #pop.ty.open { display: flex; flex-direction: column; gap: calc(8px * var(--k)); max-height: calc(456px * var(--k)); overflow-y: auto; scrollbar-width: none; } #pop .ty-t { font-size: var(--f-body); font-weight: 700; line-height: 1.3; } #pop .ty-h { font-size: var(--f-caption); line-height: 1.45; padding-bottom: 1px; color: var(--dim); }
#pop .ty-row { display: flex; align-items: center; height: 28px; flex: none; } #pop .ty-row img, #pop .ty-ic { width: 16px; height: 16px; flex: none; object-fit: contain; text-align: center; font-size: 12px; line-height: 16px; } #pop .ty-row .nm { flex: 1; min-width: 0; margin: 0 calc(8px * var(--k)) 0 calc(10px * var(--k)); font-size: var(--f-body-small); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#pop .ty-row button { font: inherit; font-size: var(--f-body-small); color: var(--foreground); background: none; border: 0; padding: 3px 8px; margin-left: calc(6px * var(--k)); cursor: pointer; display: flex; align-items: center; gap: calc(9px * var(--k)); } #pop .ty-row button:hover { background: var(--hover); } #pop .ty-row i { font-style: normal; margin-right: calc(5px * var(--k)); }
#pop .hero { display: flex; align-items: center; min-height: calc(40px * var(--k)); }
#pop .hero .hi { flex: none; width: var(--hero-slot); font-size: var(--f-display); line-height: 1; }
#pop .hero .ht { flex: 1; min-width: 0; margin-left: var(--sp14); display: flex; flex-direction: column; gap: calc(5px * var(--k)); }
#pop .hero .t { font-size: var(--f-title); font-weight: 700; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#pop .hero .c { font-size: var(--f-caption); font-weight: 700; letter-spacing: 1.2px; line-height: 1.2; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#pop .hero .tr { flex: none; margin-left: var(--sp12); }
#pop .sec { display: flex; align-items: center; justify-content: space-between; font-size: var(--f-caption); font-weight: 700; color: var(--sect); min-height: calc(20px * var(--k)); }
#pop .sec .v { font-size: var(--f-body-small); color: var(--dim); margin-right: var(--sp7); }
#pop .ibtn { font: inherit; font-size: calc(23px * var(--k)); line-height: 1; color: var(--foreground); background: none; border: 1px solid transparent; padding: var(--sp6); cursor: pointer; }
#pop .ibtn:hover { background: var(--hover); border-color: var(--hover-b); }
#pop .group { display: flex; gap: var(--sp6); }
#pop .btn { flex: 1; font: inherit; font-size: var(--f-body-small); color: var(--foreground); background: none; border: 1px solid var(--normal-b); height: calc(38px * var(--k)); padding: 0 var(--sp10); cursor: pointer; white-space: nowrap; }
#pop .btn:hover { background: var(--hover); } #pop .btn.sel { background: var(--selected); } #pop .group.low { margin: calc(11px * var(--k)) 0 calc(16px * var(--k)); } #pop .group.low .btn { height: calc(32px * var(--k)); }
#pop .info { margin: calc(-2px * var(--k)) 0; } #pop .col.net { margin-top: calc(-2px * var(--k)); } #pop .hero.tall { margin-bottom: calc(3px * var(--k)); }
#pop .slider { position: relative; height: calc(34px * var(--k)); margin: calc(6px * var(--k)) var(--sp7) 0; cursor: pointer; touch-action: none; }
#pop .slider .tk { position: absolute; left: 7px; right: 7px; top: 50%; height: 4px; margin-top: -2px; border-radius: 2px; background: color-mix(in srgb, var(--foreground) 14%, transparent); }
#pop .slider .fl { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 2px; background: var(--foreground); }
#pop .slider .tick { position: absolute; top: -2px; width: 2px; height: 8px; margin-left: -1px; background: var(--background); }
#pop .slider .kn { position: absolute; top: 50%; width: 14px; height: 14px; margin: -7px 0 0 -7px; box-sizing: border-box; border-radius: 50%; background: var(--foreground); border: 2px solid var(--background); }
#pop .toggle { width: calc(41px * var(--k)); height: calc(21px * var(--k)); box-sizing: border-box; border: 1px solid var(--normal-b); background: color-mix(in srgb, var(--foreground) 6%, transparent); padding: 2px; cursor: pointer; display: flex; }
#pop .toggle i { width: calc(16px * var(--k)); height: 100%; background: color-mix(in srgb, var(--foreground) 80%, var(--background)); } #pop .toggle.on { justify-content: flex-end; } #pop .toggle.on i { background: var(--foreground); }
#pop .col.tight { gap: calc(10px * var(--k)); }
#pop .info { display: grid; grid-template-columns: 1fr 1fr; column-gap: calc(23px * var(--k)); row-gap: calc(4px * var(--k)); line-height: calc(19px * var(--k)); } #pop .info > div { display: flex; justify-content: space-between; white-space: nowrap; }
#pop .info .l { color: var(--dim); } #pop .info .v { text-align: right; white-space: nowrap; } #pop .info .v.copy { cursor: pointer; }
/* calendar */
#pop.cal { padding: calc(18px * var(--k)) calc(75px * var(--k)) calc(16px * var(--k)) calc(78px * var(--k)); }
#pop .cal-h { display: flex; align-items: center; justify-content: center; gap: calc(26px * var(--k)); font-size: calc(51px * var(--k)); font-weight: 600; line-height: calc(66px * var(--k)); white-space: nowrap; }
#pop .cal-h .g { font-size: calc(48px * var(--k)); font-weight: 400; }
#pop .cal-y { display: flex; align-items: center; gap: calc(14px * var(--k)); margin-top: calc(17px * var(--k)); font-size: var(--f-body-small); color: var(--dim); }
#pop .cal-y .bar { flex: 1; height: 6px; background: color-mix(in srgb, var(--foreground) 12%, transparent); } #pop .cal-y .bar i { display: block; height: 100%; background: var(--foreground); }
#pop .cal-g { display: grid; grid-template-columns: calc(55px * var(--k)) repeat(7, 1fr); margin-top: calc(30px * var(--k)); text-align: center; position: relative; }
#pop .cal-g .hd { font-size: var(--f-caption); font-weight: 700; letter-spacing: 1.2px; color: var(--sect); height: calc(23px * var(--k)); line-height: calc(23px * var(--k)); } #pop .cal-g .hd.w, #pop .cal-g .wk { padding-right: calc(20px * var(--k)); }
#pop .cal-g .wk { font-size: var(--f-caption); color: color-mix(in srgb, var(--foreground) 38%, transparent); line-height: calc(44px * var(--k)); }
#pop .cal-g .d { height: calc(44px * var(--k)); display: flex; align-items: center; justify-content: center; }
#pop .cal-g .d span { box-sizing: border-box; width: calc(61px * var(--k)); height: calc(39px * var(--k)); line-height: calc(37px * var(--k)); border: 1px solid transparent; }
#pop .cal-g .d.we { color: color-mix(in srgb, var(--foreground) 62%, transparent); } #pop .cal-g .d.out { color: color-mix(in srgb, var(--foreground) 30%, transparent); }
#pop .cal-g .d.today span { border-color: var(--normal-b); font-weight: 700; }
#pop .cal-g .rule { position: absolute; left: calc(46px * var(--k)); top: calc(23px * var(--k)); bottom: 0; width: 1px; background: color-mix(in srgb, var(--foreground) 12%, transparent); }
#pop .cal-f { display: flex; align-items: center; justify-content: space-between; margin: calc(7px * var(--k)) calc(-6px * var(--k)) 0; font-size: var(--f-body-small); letter-spacing: 1.2px; color: var(--dim); height: calc(30px * var(--k)); }
#pop .cal-f button { font: inherit; color: var(--foreground); background: none; border: 0; cursor: pointer; padding: 4px 10px; letter-spacing: 0; }
/* world clock */
#pop.ew { padding: calc(7px * var(--k)) calc(16px * var(--k)) calc(16px * var(--k)); }
#pop .ew-here { height: calc(34px * var(--k)); position: relative; font-size: var(--f-body-small); color: var(--dim); }
#pop .ew-here span { position: absolute; top: 0; left: 50%; white-space: pre; }
#pop .ew-t { display: flex; align-items: center; justify-content: center; gap: calc(11px * var(--k)); font-size: var(--f-subtitle); font-weight: 700; margin: 0 0 calc(14px * var(--k)); }
#pop .ew-t canvas { width: calc(37px * var(--k)); height: calc(37px * var(--k)); }
#pop .ew-rows { display: flex; flex-direction: column; gap: calc(8px * var(--k)); }
#pop .ew-row { background: color-mix(in srgb, var(--foreground) 5%, transparent); padding: calc(15px * var(--k)) calc(14px * var(--k)) calc(6px * var(--k)); }
#pop .ew-row .top { display: flex; align-items: flex-start; }
#pop .ew-row .nm { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: calc(5px * var(--k)); }
#pop .ew-row .nm b { font-size: var(--f-subtitle); font-weight: 600; line-height: 1.3; } #pop .ew-row .nm span { font-size: var(--f-body-small); color: color-mix(in srgb, var(--foreground) 42%, transparent); line-height: 1.3; }
#pop .ew-row .wx { font-size: var(--f-body-small); color: var(--dim); margin: calc(4px * var(--k)) calc(11px * var(--k)) 0 0; white-space: nowrap; } #pop .ew-row .wx i { font-style: normal; margin-left: calc(7px * var(--k)); }
#pop .ew-row .tm { display: flex; flex-direction: column; align-items: flex-end; gap: 1px; } #pop .ew-row .tm b { font-size: var(--f-heading); font-weight: 600; line-height: 1.2; white-space: nowrap; }
#pop .ew-row .tm b small { font-size: var(--f-caption); font-weight: 400; color: var(--dim); margin-left: calc(4px * var(--k)); } #pop .ew-row .tm span { font-size: var(--f-caption); color: color-mix(in srgb, var(--foreground) 42%, transparent); }
#pop .ew-strip { position: relative; height: calc(21px * var(--k)); margin-top: calc(1px * var(--k)); }
#pop .ew-strip .tk { position: absolute; left: 0; right: 0; top: 50%; height: 4px; margin-top: -2px; border-radius: 2px; background: color-mix(in srgb, var(--foreground) 10%, transparent); }
#pop .ew-strip .lit { position: absolute; top: 0; bottom: 0; border-radius: 2px; background: color-mix(in srgb, var(--foreground) 28%, transparent); }
#pop .ew-strip .now { position: absolute; top: 50%; width: 12px; height: 12px; margin: -6px 0 0 -6px; border-radius: 50%; background: #E5C736; } #pop .ew-strip .now.moon { background: color-mix(in srgb, var(--foreground) 45%, var(--background)); }
#pop .ew-add { margin-top: calc(16px * var(--k)); width: 100%; font: inherit; color: var(--foreground); background: color-mix(in srgb, var(--foreground) 4%, transparent); border: 1px solid var(--normal-b); height: calc(37px * var(--k)); cursor: pointer; } #pop .ew-add:hover { background: var(--hover); } #pop .ew-add span { margin-right: calc(16px * var(--k)); }
#pop .ew-search { margin-top: calc(8px * var(--k)); display: none; flex-direction: column; gap: 2px; } #pop .ew-search.on { display: flex; }
#pop .ew-search input { font: inherit; color: var(--foreground); background: color-mix(in srgb, var(--foreground) 6%, transparent); border: 1px solid var(--normal-b); padding: var(--sp6) var(--sp10); outline: none; }
#pop .ew-search div { padding: var(--sp6) var(--sp10); cursor: pointer; } #pop .ew-search div:hover, #pop .ew-search div.cur { background: var(--hover); }
#pop .ew-row .rm { position: absolute; right: 4px; top: 2px; display: none; cursor: pointer; color: var(--dim); } #pop .ew-row { position: relative; } #pop .ew-row:hover .rm { display: block; }
/* weather */
#pop.wx { padding: calc(16px * var(--k)); }
#pop .wx-top { display: flex; height: calc(101px * var(--k)); }
#pop .wx-now { display: flex; align-items: center; width: calc(261px * var(--k)); padding-left: calc(18px * var(--k)); box-sizing: border-box; }
#pop .wx-now .g { font-size: calc(63px * var(--k)); line-height: 1; } #pop .wx-now .n { font-size: calc(56px * var(--k)); font-weight: 700; line-height: 1; margin-left: calc(38px * var(--k)); transform: translateY(calc(-12px * var(--k))); }
#pop .wx-now .u { font-size: calc(29px * var(--k)); align-self: flex-start; margin: calc(17px * var(--k)) 0 0 calc(2px * var(--k)); }
#pop .wx-d { flex: 1; padding-top: calc(4px * var(--k)); } #pop .wx-d .loc { font-size: var(--f-caption); letter-spacing: 1.6px; color: var(--dim); white-space: nowrap; } #pop .wx-d .loc i { font-style: normal; margin-right: calc(9px * var(--k)); }
#pop .wx-d .cols { display: grid; grid-template-columns: calc(86px * var(--k)) calc(109px * var(--k)) auto; margin-top: calc(17px * var(--k)); row-gap: calc(8px * var(--k)); }
#pop .wx-d .cols span { font-size: var(--f-caption); letter-spacing: 1.6px; color: var(--sect); } #pop .wx-d .cols b { font-weight: 400; font-size: var(--f-subtitle); white-space: nowrap; }
#pop .wx-days { display: flex; justify-content: center; gap: calc(52px * var(--k)); padding-top: calc(16px * var(--k)); }
#pop .wx-day { display: flex; align-items: center; gap: calc(12px * var(--k)); } #pop .wx-day .g { font-size: calc(28px * var(--k)); line-height: 1; }
#pop .wx-day .n { font-size: var(--f-caption); letter-spacing: 1.6px; color: var(--sect); } #pop .wx-day .t { font-size: var(--f-body); margin-top: calc(3px * var(--k)); } #pop .wx-day .t i { font-style: normal; color: var(--sect); margin-left: calc(7px * var(--k)); }
/* agents */
#pop .ag-grid { display: grid; grid-template-columns: repeat(4, 1fr); row-gap: calc(31px * var(--k)); margin: calc(1px * var(--k)) calc(-6px * var(--k)) calc(11px * var(--k)); } #pop .ag-grid.b { margin: calc(4px * var(--k)) calc(-6px * var(--k)) calc(10px * var(--k)); } #pop .sec.up { margin-top: calc(-4px * var(--k)); }
#pop .ag { font: inherit; color: var(--foreground); background: none; border: 0; padding: 0; cursor: pointer; display: flex; flex-direction: column; align-items: center; gap: calc(11px * var(--k)); }
#pop .ag .lg { height: calc(48px * var(--k)); width: calc(48px * var(--k)); display: flex; align-items: center; justify-content: center; font-size: calc(50px * var(--k)); line-height: 1; } #pop .ag img { width: 100%; height: 100%; object-fit: contain; }
#pop .ag span { font-weight: 600; } #pop .ag:hover span, #pop .ag.cur span { color: var(--accent); }
#pop .ag-list { display: flex; flex-direction: column; gap: var(--sp6); } #pop .ag-row { display: flex; align-items: center; gap: var(--sp10); } #pop .ag-row img { width: 22px; height: 22px; } #pop .ag-row b { flex: 1; font-weight: 600; } #pop .ag-row span { color: var(--dim); }
.tip { position: absolute; z-index: 12; box-sizing: border-box; border: 1px solid var(--foreground); background: var(--background); color: var(--foreground); font-size: var(--f-body); line-height: 1.3; padding: calc(5px * var(--s)) calc(7.8px * var(--s)); white-space: nowrap; pointer-events: none; display: none; }
`;

const h = (tag, cls, kids) => { const e = document.createElement(tag); if (cls) e.className = cls; if (kids != null) for (const k of [].concat(kids)) if (k != null && k !== false) e.append(k); return e; };
// A QML ".pragma library" file as an object of its functions and variables.
export const qmlLib = (src, deps = {}) => { const body = String(src).replace(/^\s*\.(?:pragma|import)\b.*$/gm, ""), names = [...body.matchAll(/^(?:function|var)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  return new Function(...Object.keys(deps), `${body}\nreturn { ${[...new Set(names)].join(", ")} };`)(...Object.values(deps)); };

export function createPanels({ root, host }) {
  document.head.append(Object.assign(document.createElement("style"), { textContent: CSS }));
  const el = root, tip = h("div", "tip"); document.body.append(tip);
  const S = { id: null, anchor: null, timers: [], onKey: null }; const P = `${host.OM}/shell/plugins/`;
  const libs = {}; const need = async (name, files, make) => (libs[name] ||= (async () => { const r = await host.readText(files.map((f) => P + f)); return make(...files.map((f) => r[P + f])); })());
  const W = (units) => { el.style.width = Math.round(units * host.textPx() / 12) + "px"; }; const tr = host.tr, every = (ms, fn) => { const t = setInterval(() => { if (S.id) fn(); }, ms); S.timers.push(t); };
  // A screen narrower than the panel shrinks the whole panel to fit (the panel keeps Omarchy's proportions), and a zoomed element's own left and top are zoomed with it.
  const place = () => { if (!S.id) return; const up = /^(left|right)$/.test(document.body.dataset.bar), g = Math.round(4 * host.textPx() / 12), full = el.offsetWidth, top = (up ? 0 : document.getElementById("bar").offsetHeight) + g, z = Math.min(1, (innerWidth - 2 * g - (up ? document.getElementById("bar").offsetWidth : 0)) / full, (innerHeight - top - g) / el.offsetHeight); el.style.zoom = z < 1 ? String(z) : ""; const w = full * z, a = S.anchor?.getBoundingClientRect(), c = a ? (a.left + a.right) / 2 : innerWidth / 2;
    // The bar may be on any edge (omarchy-bar position): the panel opens beside it, by its button.
    const pos = document.body.dataset.bar || "top", bw = document.getElementById("bar").offsetWidth, h = el.offsetHeight * z, mid = a ? (a.top + a.bottom) / 2 : innerHeight / 2;
    if (pos === "left" || pos === "right") { el.style.left = Math.round((pos === "left" ? bw + g : innerWidth - bw - g - w) / z) + "px"; el.style.top = Math.round(Math.max(g, Math.min(innerHeight - g - h, mid - h / 2)) / z) + "px"; return; }
    el.style.left = Math.round(Math.max(g, Math.min(innerWidth - g - w, c - w / 2)) / z) + "px"; el.style.top = pos === "bottom" ? Math.round((innerHeight - top - h) / z) + "px" : z < 1 ? Math.round(top / z) + "px" : ""; };
  const close = () => { if (!S.id) return; S.timers.forEach(clearInterval); S.timers = []; S.anchor?.classList.remove("on"); S.id = S.anchor = S.onKey = S.redraw = null; el.classList.remove("open"); el.replaceChildren(); host.restoreFocus?.(); };
  // One panel is built at a time: a second open waits for the first to finish drawing, so two never end up in the same box.
  let building = Promise.resolve(); const open = (id, anchor, o = {}) => (building = building.then(() => open1(id, anchor, o), () => open1(id, anchor, o)));
  const open1 = async (id, anchor, o = {}) => { const same = S.id === id; close(); if (same && o.toggle) return; const build = BUILD[id]; if (!build) return false;
    S.id = id; S.anchor = anchor; anchor?.classList.add("on"); el.className = ""; el.style.width = ""; el.style.zoom = ""; el.style.top = ""; host.takeFocus?.();
    try { await build(o); } catch (e) { close(); host.toast(String(e?.message || e)); return; } if (S.id !== id) return; el.classList.add("open"); place(); };
  addEventListener("pointerdown", (e) => { if (S.id && !el.contains(e.target) && !(S.anchor && S.anchor.contains(e.target))) close(); }, true);
  addEventListener("resize", place);

  // ---- shared parts ----
  const hero = (glyph, title, caption, trailing) => { const t = h("div", "t", title), c = h("div", "c", caption); const e = h("div", "hero", [h("div", "hi", glyph), h("div", "ht", [t, c]), trailing ? h("div", "tr", trailing) : null]); e.t = t; e.c = c; e.i = e.firstChild; return e; };
  const sep = () => h("div", "sep"), sec = (label, value) => { const v = value != null ? h("span", "v", value) : null; const e = h("div", "sec", [h("span", "", label), v]); e.v = v; return e; };
  const slider = ({ value, steps, onInput, onChange }) => { const fl = h("div", "fl"), kn = h("div", "kn"), tk = h("div", "tk", [fl]), e = h("div", "slider", [tk, kn]); let v = value;
    if (steps) for (let i = 1; i < steps; i++) tk.append(Object.assign(h("div", "tick"), { style: `left:${(i / steps) * 100}%` }));
    const draw = () => { fl.style.width = v * 100 + "%"; kn.style.left = `calc(7px + (100% - 14px) * ${v})`; }; draw();
    const at = (ev) => { const r = tk.getBoundingClientRect(); let x = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)); if (steps) x = Math.round(x * steps) / steps; if (x !== v) { v = x; draw(); onInput?.(v); } };
    e.onpointerdown = (ev) => { e.setPointerCapture(ev.pointerId); at(ev); e.onpointermove = at; }; e.onpointerup = () => { e.onpointermove = null; onChange?.(v); }; e.set = (x) => { v = x; draw(); }; return e; };
  const group = (items, selected, onPick, cls) => { const g = h("div", "group" + (cls ? " " + cls : "")); for (const it of items) { const b = h("button", "btn" + (it.value === selected ? " sel" : ""), it.label); if (it.tip) hint(b, it.tip); b.onclick = () => onPick(it.value, b, g); g.append(b); } return g; };
  function hint(node, text) { node.addEventListener("pointerenter", () => { clearTimeout(hint.t); hint.t = setTimeout(() => { const t = typeof text === "function" ? text() : text; if (!t || !node.isConnected) return; tip.textContent = t; tip.style.display = "block"; const r = node.getBoundingClientRect(), w = tip.offsetWidth, below = r.bottom + 8 + tip.offsetHeight < innerHeight;
      tip.style.left = Math.round(Math.max(6, Math.min(innerWidth - 6 - w, (r.left + r.right) / 2 - w / 2))) + "px"; tip.style.top = Math.round(below ? r.bottom + 8 : r.top - 8 - tip.offsetHeight) + "px"; }, 500); });
    const off = () => { clearTimeout(hint.t); tip.style.display = "none"; }; node.addEventListener("pointerleave", off); node.addEventListener("pointerdown", off); }
  const fmt = (v, d) => (d === undefined ? String(v) : Number(v).toFixed(d));

  const BUILD = {
    // ---- audio: Omarchy's panel for a machine with no sink reads "Silenced"; with one, wpctl's volume ----
    async "omarchy.audio"() { W(380); const A = await host.audio();
      const level = (v, muted) => (muted || v <= 0 ? tr("audio.level.silenced", "Silenced") : v < 0.15 ? tr("audio.level.whisper", "Whisper") : v < 0.3 ? tr("audio.level.murmur", "Murmur") : v < 0.5 ? tr("audio.level.easyListening", "Easy listening") : v < 0.7 ? tr("audio.level.steadyGroove", "Steady groove") : v < 0.85 ? tr("audio.level.crankedUp", "Cranked up") : v < 1 ? tr("audio.level.partyMode", "Party mode") : tr("audio.level.concertHall", "Concert hall"));
      const glyph = (v, muted) => (!A.sink ? "\u{eee8}" : muted || v <= 0 ? "\u{eee8}" : v >= 0.67 ? "\u{f028}" : v >= 0.34 ? "\u{f027}" : "\u{f026}");
      let v = A.volume, muted = A.muted; const tg = h("div", "toggle" + (A.sink && !muted ? " on" : ""), [h("i")]), hd = hero(glyph(v, muted), tr("audio.title", "Audio"), level(v, muted).toUpperCase(), tg), out = sec(tr("audio.output", "OUTPUT"), Math.round(v * 100) + "%");
      const draw = () => { hd.i.textContent = glyph(v, muted); hd.c.textContent = level(v, muted).toUpperCase(); out.v.textContent = Math.round(v * 100) + "%"; tg.classList.toggle("on", !!A.sink && !muted); host.audioChanged?.(v, muted || !A.sink); };
      hint(tg, () => (A.sink && !muted ? tr("audio.mute", "Mute") : tr("audio.unmute", "Unmute"))); tg.onclick = () => { if (!A.sink) return; muted = !muted; host.sh(`wpctl set-mute @DEFAULT_AUDIO_SINK@ ${muted ? 1 : 0}`); draw(); };
      const sl = slider({ value: v, onInput: (x) => { if (!A.sink) return sl.set(0); v = x; draw(); }, onChange: (x) => { if (A.sink) host.sh(`wpctl set-volume @DEFAULT_AUDIO_SINK@ ${x.toFixed(2)}`); } });
      el.append(h("div", "col", [hd, sep(), h("div", "", [out, sl])])); },

    // ---- network: omarchy-network-status and omarchy-dns, formatted by the network panel's Model.js ----
    async "omarchy.network"() { W(380); const M = await need("net", ["panels/network/Model.js"], (a) => qmlLib(a));
      const read = async () => M.parseKeyValue(await host.sh("omarchy-network-status --verbose 2>/dev/null")); let info = await read(), thr = null; const dns = (await host.sh("omarchy-dns 2>/dev/null")).trim() || "DHCP";
      const up = !!info.iface && !!info.ip, phrases = [1, 2, 3, 4, 5, 6, 7].map((n) => tr("network.phrase" + n, "")).filter(Boolean); let ph = Math.floor(Math.random() * Math.max(1, phrases.length));
      const title = up ? (info.type === "ethernet" ? tr("network.ethernet", "Ethernet") : info.iface) : tr("network.noConnection", "No Connection");
      const speed = h("button", "ibtn", "\u{f04c5}"); hint(speed, tr("network.runSpeedTest", "Run speed test")); speed.onclick = () => { close(); host.terminal("omarchy-speedtest"); };
      const hd = hero(window.netGlyph?.() || "\u{f092e}", title, (up ? phrases[ph] || "" : tr("network.notConnected", "Not connected")).toUpperCase(), up ? speed : null), col = h("div", "col", [hd]); el.append(col); if (!up) return;
      const g = h("div", "info"), cells = {}; for (const k of ["ping", "packetLoss", "receiving", "sending", "downloaded", "uploaded", "ipAddress", "gateway"]) { cells[k] = h("span", "v", "--"); g.append(h("div", "", [h("span", "l", tr("network." + k, k)), cells[k]])); }
      for (const k of ["ipAddress", "gateway"]) { cells[k].classList.add("copy"); hint(cells[k], tr(k === "ipAddress" ? "network.copyIp" : "network.copyGateway", "Copy")); cells[k].onclick = () => navigator.clipboard.writeText(cells[k].textContent).catch(() => {}); }
      let samples = [];
      const draw = () => { const has = samples.length > 0; cells.ping.textContent = M.formatPingLatency(M.averagePingLatency(samples, 5), has, tr, fmt); cells.packetLoss.textContent = M.formatPacketLoss(M.pingPacketLossPercent(samples), has, fmt);
        cells.receiving.textContent = thr ? M.formatRate(thr.downloadRate, fmt) : "--"; cells.sending.textContent = thr ? M.formatRate(thr.uploadRate, fmt) : "--";
        cells.downloaded.textContent = M.formatBytes(parseFloat(info.rx_bytes || "0"), fmt); cells.uploaded.textContent = M.formatBytes(parseFloat(info.tx_bytes || "0"), fmt); cells.ipAddress.textContent = info.ip || "--"; cells.gateway.textContent = info.gateway || "--"; };
      let last = { rx: parseFloat(info.rx_bytes || "0"), tx: parseFloat(info.tx_bytes || "0"), at: performance.now() }; if (info.internet_ping_ms) samples = M.appendPingSample(samples, info.internet_ping_ms, 20); draw();
      every(1500, async () => { const o = (await host.sh(`cat /sys/class/net/${info.iface}/statistics/rx_bytes /sys/class/net/${info.iface}/statistics/tx_bytes 2>/dev/null`)).trim().split("\n").map(Number); if (o.length < 2) return; const now = performance.now(), dt = (now - last.at) / 1000;
        thr = { downloadRate: Math.max(0, (o[0] - last.rx) / dt), uploadRate: Math.max(0, (o[1] - last.tx) / dt) }; last = { rx: o[0], tx: o[1], at: now }; info.rx_bytes = String(o[0]); info.tx_bytes = String(o[1]); draw(); });
      every(3000, () => { if (phrases.length) hd.c.textContent = phrases[(ph = (ph + 1) % phrases.length)].toUpperCase(); });
      every(5000, async () => { const o = (await host.sh("curl -s -o /dev/null -m 3 -w '%{time_connect}' http://1.1.1.1/ 2>/dev/null | awk '$1 > 0 { printf \"%.1f\", $1 * 1000 }'")   /* the time to open a connection: a relay carries TCP, not ping's ICMP */).trim(); samples = M.appendPingSample(samples, o, 20); draw(); });
      const pick = async (p, b, grp) => { if (p === "Custom") { close(); return host.terminal("omarchy-dns Custom"); } for (const x of grp.children) x.classList.toggle("sel", x === b); await host.sh(`omarchy-dns ${p} >/dev/null 2>&1`); };
      col.append(g, sep(), h("div", "col tight net", [sec(tr("network.dnsProvider", "DNS PROVIDER")), group(["DHCP", "Cloudflare", "Google", "Custom"].map((p) => ({ value: p, label: p === "Custom" ? tr("network.dnsCustom", "Custom") : p, tip: p === "DHCP" ? tr("network.dnsFromDhcp", "") : p === "Custom" ? tr("network.setCustomDns", "") : tr("network.setDnsTo", "").replace("%1", p) })), dns, pick)])); },

    // ---- display: the tab is the monitor; the text size is Omarchy's own (omarchy-display-text-size) ----
    async "omarchy.monitor"() { W(380); const m = host.monitor(); let px = host.textPx();
      const sizes = [10, 11, 12, 13, 14, 16, 18], near = (p) => sizes.reduce((b, s, i) => (Math.abs(s - p) < Math.abs(sizes[b] - p) ? i : b), 0), ts = sec(tr("monitor.textSize", "TEXT SIZE"), px + "px");
      const sl = slider({ value: near(px) / (sizes.length - 1), steps: sizes.length - 1, onInput: (v) => { ts.v.textContent = sizes[Math.round(v * (sizes.length - 1))] + "px"; }, onChange: (v) => { const n = sizes[Math.round(v * (sizes.length - 1))]; if (n !== px) { px = n; host.setTextPx(n); } } });
      const scales = [1, 1.25, 1.67, 2, 3, 4], pick = (v) => host.setScale(v);
      el.append(h("div", "col", [hero("\u{f0379}", m.title, `${m.width}×${m.height} · ${m.hz} Hz`), sep(), h("div", "", [ts, sl]), sep(), h("div", "col tight", [sec(tr("monitor.scale", "SCALE")), group(scales.map((s) => ({ value: s, label: s + "x" })), scales.reduce((b, s) => (Math.abs(s - m.scale) < Math.abs(b - m.scale) ? s : b), 1), pick, "low")])])); },

    // ---- calendar: the clock panel, from its Model.js (month grid, ISO weeks, how far the year is) ----
    async "omarchy.clock"() { el.classList.add("cal"); W(560); const M = await need("clock", ["panels/clock/Model.js"], (a) => qmlLib(a)); const now = new Date(); let y = now.getFullYear(), m = now.getMonth(); const ws = host.weekStart?.() ?? 0;
      const head = h("div", "cal-h", [h("span", "g", "\u{f00ed}"), h("span", "", `${now.toLocaleDateString("en", { month: "long" })} ${now.getDate()}`)]), pct = M.yearProgressPercent(now.getFullYear(), now.getMonth(), now.getDate());
      const yr = h("div", "cal-y", [h("span", "", String(now.getFullYear())), h("div", "bar", [Object.assign(h("i"), { style: `width:${pct}%` })]), h("span", "", pct + "%")]), g = h("div", "cal-g"), label = h("span", ""), names = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
      const draw = () => { const grid = M.monthGrid(y, m, ws, M.keyForDate(now)), order = M.weekdayOrder(ws); g.replaceChildren(h("div", "hd w", "W"), ...order.map((d) => h("div", "hd", names[d])), h("div", "rule"));
        for (const w of grid) { g.append(h("div", "wk", String(w.week))); for (const c of w.days) g.append(day(c)); }
        label.textContent = `${new Date(y, m, 1).toLocaleDateString("en", { month: "long" }).toUpperCase()} ${y}`; };
      const day = (c) => h("div", "d" + (!c.inMonth ? " out" : c.weekend ? " we" : "") + (c.today ? " today" : ""), [h("span", "", String(c.day))]);
      const step = (d) => { const s = M.stepMonth(y, m, d); y = s.year; m = s.month; draw(); }, prev = h("button", "", "\u{2039}"), next = h("button", "", "\u{203a}"); prev.onclick = () => step(-1); next.onclick = () => step(1); draw();
      S.onKey = (e) => { if (e.key === "ArrowLeft") step(-1); else if (e.key === "ArrowRight") step(1); else return false; return true; };
      el.append(head, yr, g, h("div", "cal-f", [prev, label, next])); },

    // ---- world clock: elsewhen's Model.js and Sun.js; the zones' offsets come from the browser, the weather from Open-Meteo ----
    async "omarchy.elsewhen"() { el.classList.add("ew"); W(340);
      const L = await need("ew", ["panels/elsewhen/Model.js", "panels/elsewhen/GlobeModel.js", "panels/elsewhen/Sun.js", "panels/elsewhen/cities.json", "panels/elsewhen/world.json"], (a, b, c, d, e) => ({ M: qmlLib(a), Sun: qmlLib(c, { Solar: qmlLib(b) }), cities: JSON.parse(d), world: JSON.parse(e) })); const { M, Sun, cities, world } = L;
      let zones = M.parseZones(host.store.get("elsewhen", "") || M.DEFAULT_ZONES); const hour24 = false, units = M.resolveUnits("", host.imperial() ? "F" : "C");
      const probeOf = (ids, at) => { const map = {}; for (const id of ids) try { const p = new Intl.DateTimeFormat("en-US", { timeZone: id, timeZoneName: "short", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23" }).formatToParts(at), v = (t) => p.find((x) => x.type === t)?.value;
          const asUtc = Date.UTC(+v("year"), +v("month") - 1, +v("day"), +v("hour"), +v("minute"), +v("second")); map[id] = { abbr: v("timeZoneName"), offsetMinutes: Math.round((asUtc - Math.floor(at / 1000) * 1000) / 60000) }; } catch {} return map; };
      let named = {}; const probeNames = async () => { try { named = M.parseProbe(await host.sh(`for z in ${zones.map((z) => "'" + z.id.replace(/[^A-Za-z0-9_+\-\/]/g, "") + "'").join(" ")}; do TZ="$z" date "+$z|%Z|%z"; done`)); if (S.id === "omarchy.elsewhen") draw(); } catch {} };
      const globe = h("canvas"); const drawGlobe = () => { const px = Math.round(37 * host.textPx() / 14) * 2; globe.width = globe.height = px; const g = globe.getContext("2d"), R = px / 2 - 2, cs = getComputedStyle(el), fg = cs.getPropertyValue("--foreground").trim() || "#aaa", bg = cs.getPropertyValue("--background").trim() || "#111";
        const lon0 = (-new Date().getTimezoneOffset() / 4) * Math.PI / 180, lat0 = 0.35, sl = Math.sin(lat0), cl = Math.cos(lat0); g.clearRect(0, 0, px, px); g.save(); g.beginPath(); g.arc(px / 2, px / 2, R, 0, 7); g.fillStyle = bg; g.fill(); g.globalAlpha = 0.3; g.fillStyle = fg; g.fill(); g.globalAlpha = 1; g.clip(); g.fillStyle = fg;
        for (const poly of world) { let seen = false; g.beginPath(); for (let i = 0; i < poly.length; i += 2) { const lo = poly[i] * Math.PI / 180 - lon0, la = poly[i + 1] * Math.PI / 180, c = sl * Math.sin(la) + cl * Math.cos(la) * Math.cos(lo); let x = Math.cos(la) * Math.sin(lo), y = cl * Math.sin(la) - sl * Math.cos(la) * Math.cos(lo);
            if (c < 0) { const n = Math.hypot(x, y) || 1; x /= n; y /= n; } else seen = true; const X = px / 2 + R * x, Y = px / 2 - R * y; if (i) g.lineTo(X, Y); else g.moveTo(X, Y); } if (seen) { g.closePath(); g.fill(); } }
        g.restore(); g.beginPath(); g.arc(px / 2, px / 2, R, 0, 7); g.lineWidth = 2; g.globalAlpha = 0.75; g.strokeStyle = fg; g.stroke(); };
      const coords = (z) => { if (z.lat !== undefined) return { lat: z.lat, lon: z.lon }; const c = cities.find((x) => x[1] === z.id && x[0] === z.label) || cities.find((x) => x[1] === z.id); return c ? { lat: c[2], lon: c[3] } : null; };
      const wx = host.cache.ew ||= {}; const kind = { sunny: "\u{f05a8}", partly: "\u{f0595}", cloudy: "\u{f0590}", rain: "\u{f0597}", snow: "\u{f0598}" };
      const here = h("div", "ew-here"), rowsEl = h("div", "ew-rows"), add = h("button", "ew-add", [h("span", "", "+"), tr("elsewhen.addCity", "Add a city").replace(/^\+\s*/, "")]), search = h("div", "ew-search");
      const arc = (text) => { here.replaceChildren(); const n = text.length, cw = parseFloat(getComputedStyle(el).fontSize) * 0.6 * (13 / 14); [...text].forEach((ch, i) => { const t = (i - (n - 1) / 2) / ((n - 1) / 2 || 1), s = h("span", "", ch); s.style.transform = `translate(${(i - n / 2) * cw}px, ${6 + 9 * t * t}px) rotate(${t * 13}deg)`; here.append(s); }); };
      const draw = () => { const now = Date.now(), probe = probeOf(zones.map((z) => z.id), now); for (const id in probe) if (named[id]?.abbr) probe[id].abbr = named[id].abbr; const local = -new Date(now).getTimezoneOffset(), rows = M.rows(zones, probe, now, local, hour24, null), lp = M.localParts(now);
        arc(`It's ${M.formatTime(lp, hour24, null)} ${M.meridiem(lp, null)} here`);
        rowsEl.replaceChildren(...rows.map((r, i) => { const z = zones[i], c = coords(z), f = wx[M.factsKey(z)], sun = c ? Sun.sunTimes(c.lat, c.lon, Sun.localMidnightMs(now, r.offsetMinutes) + 43200000, r.offsetMinutes) : null;
          const spans = sun ? Sun.litSpans(sun) : [{ x0: M.daylightStart(), x1: M.daylightEnd() }], lit = sun ? Sun.litAt(sun, r.progress * 1440) : r.lit, rm = h("span", "rm", "\u{d7}"); rm.onclick = () => { zones = M.removeZoneAt(zones, i); host.store.set("elsewhen", M.serializeZones(zones)); draw(); };
          return h("div", "ew-row", [zones.length > 1 ? rm : null, h("div", "top", [h("div", "nm", [h("b", "", r.label), h("span", "", r.date + (r.dayLabel ? ` · ${r.dayLabel}` : ""))]), f ? h("div", "wx", [M.tempLabel(f, units, null), h("i", "", kind[M.weatherKind(f.w)] || "")]) : null,
            h("div", "tm", [h("b", "", [r.time, r.meridiem ? h("small", "", r.meridiem) : null]), h("span", "", `${r.abbr} ${r.relative}`.trim())])]),
            h("div", "ew-strip", [h("div", "tk", spans.map((s) => Object.assign(h("div", "lit"), { style: `left:${s.x0 * 100}%;width:${(s.x1 - s.x0) * 100}%` }))), Object.assign(h("div", "now" + (lit ? "" : " moon")), { style: `left:${r.progress * 100}%` })])]); })); };
      const weather = async () => { if (host.offline) return; const pts = [], keys = []; zones.forEach((z) => { const c = coords(z), k = M.factsKey(z); if (c && M.weatherStale(wx[k], Date.now(), c)) { pts.push(c); keys.push(k); } }); if (!pts.length) return;
        try { Object.assign(wx, M.parseForecast(await (await fetch(M.forecastUrl(pts))).text(), keys, Date.now(), pts)); if (S.id === "omarchy.elsewhen") draw(); } catch {} };
      const input = h("input"); input.placeholder = tr("elsewhen.searchCities", "Search cities…"); search.append(input); let hits = [], cur = 0;
      // Omarchy's own search: every time-zone city and its aliases (Model.zoneOptions, searchZones), then the places the geocoder knows (placeOptions, mergePlaces).
      let options = null, seq = 0; const placeCache = {};
      const loadOptions = async () => { if (options) return; let text = ""; try { text = await host.sh("timedatectl list-timezones 2>/dev/null"); } catch {} if (!/\//.test(text)) { try { text = Intl.supportedValuesOf("timeZone").join("\n"); } catch {} } options = M.zoneOptions(text, []); };
      const drawHits = () => { while (search.children.length > 1) search.lastChild.remove(); hits.forEach((c, i) => { const d = h("div", i === cur ? "cur" : "", `${c.label}  ·  ${c.region || String(c.value).replace(/_/g, " ")}`); d.onclick = () => choose(c); search.append(d); }); };
      const choose = (c) => { const known = c.lat !== undefined ? { lat: c.lat, lon: c.lon } : (() => { const g = cities.find((x) => x[1] === c.value && x[0] === c.label); return g ? { lat: g[2], lon: g[3] } : null; })();
        zones = M.addZone(zones, c.value, c.label, known); host.store.set("elsewhen", M.serializeZones(zones)); search.classList.remove("on"); input.value = ""; hits = []; drawHits(); draw(); weather(); probeNames(); };
      const find = () => { const q = input.value, pq = M.placeQuery(q), left = (options || []).filter((o) => !zones.some((z) => z.id === o.value && z.label === o.label));
        hits = q.trim() ? M.mergePlaces(M.searchZones(left, q, 6), placeCache[pq] || [], zones, 10) : []; cur = Math.min(cur, Math.max(0, hits.length - 1)); drawHits(); };
      input.oninput = async () => { cur = 0; const mine = ++seq; await loadOptions(); if (mine !== seq) return; find(); const pq = M.placeQuery(input.value); if (host.offline || !pq || placeCache[pq]) return;
        await new Promise((r) => setTimeout(r, 250)); if (mine !== seq) return; try { placeCache[pq] = M.placeOptions(await (await fetch(M.geocodeUrl(pq))).text()); } catch { return; } if (mine === seq) find(); };
      input.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Escape") { search.classList.remove("on"); } else if (e.key === "ArrowDown") { e.preventDefault(); cur = M.moveSelection(cur, 1, hits.length); drawHits(); } else if (e.key === "ArrowUp") { e.preventDefault(); cur = M.moveSelection(cur, -1, hits.length); drawHits(); } else if (e.key === "Enter" && hits[cur]) choose(hits[cur]); };
      add.onclick = () => { search.classList.toggle("on"); if (search.classList.contains("on")) { input.focus(); loadOptions(); } };
      el.append(here, h("div", "ew-t", [h("span", "", "World"), globe, h("span", "", "Clock")]), rowsEl, add, search); draw(); drawGlobe(); weather(); probeNames(); every(5000, draw); },

    // ---- weather: the weather panel's Model.js over Open-Meteo, for where this browser is ----
    async "omarchy.weather"() { el.classList.add("wx"); W(480); const D = await host.weather(); if (!D) throw new Error("The weather could not be read.");
      const M = D.M, cur = D.current, imp = D.imperial, u = imp ? "F" : "C";
      el.append(h("div", "wx-top", [h("div", "wx-now", [h("span", "g", D.icon), h("span", "n", imp ? cur.temp_F : cur.temp_C), h("span", "u", "°" + u)]),
        h("div", "wx-d", [h("div", "loc", [h("i", "", "\u{f041}"), String(D.place.name || "").toUpperCase()]), h("div", "cols", [h("span", "", "FEELS"), h("span", "", "WIND"), h("span", "", "HUMID"),
          h("b", "", M.formatTemp(imp ? cur.FeelsLikeF : cur.FeelsLikeC, imp)), h("b", "", imp ? `${cur.windspeedMiles} mph` : `${cur.windspeedKmph} km/h`), h("b", "", cur.humidity + "%")])])]), sep(),
        h("div", "wx-days", D.days.map((d) => h("div", "wx-day", [h("span", "g", M.dayIcon(d)), h("div", "", [h("div", "n", M.dayName(d.date).toUpperCase()), h("div", "t", [M.bareTempForDay(d, "max", imp), h("i", "", M.bareTempForDay(d, "min", imp))])])])))); },

    // ---- tray icons: Omarchy's list behind the chevron, each icon pinned to the bar or hidden from it ----
    "omarchy.tray"() { W(300); el.className = "ty"; const T = host.tray(); const draw = () => { const rows = T.items.map((it) => { const u = T.icon(it.icon), pinned = T.pinned.includes(it.id), hidden = T.hidden.includes(it.id);
        const btn = (glyph, label, kind) => { const b = h("button", "", [h("i", "", glyph), label]); b.onclick = () => T.toggle(kind, it.id); return b; };
        return h("div", "ty-row", [u ? Object.assign(h("img"), { src: u, alt: "" }) : h("span", "ty-ic", T.name(it).slice(0, 1).toUpperCase()), h("span", "nm", T.name(it)), btn("\u{f06e}", hidden ? tr("tray.show", "Show") : tr("tray.hide", "Hide"), "hide"), btn("\u{f08d}", pinned ? tr("tray.unpin", "Unpin") : tr("tray.pin", "Pin"), "pin")]); });
      el.replaceChildren(h("b", "ty-t", tr("tray.title", "Tray icons")), h("div", "ty-h", tr("tray.help", "Pinned icons stay visible. Hidden icons never show.")), ...(rows.length ? rows : [h("div", "ty-h", h("i", "", tr("tray.empty", "No tray items reporting.")))])); place(); };
      S.redraw = draw; draw(); },
    // ---- agents: with no account yet, Omarchy's "set up your agent" choice; signing in is Omarchy's own command, in a terminal ----
    async "omarchy.agents"() { W(380); const accounts = await host.agents();
      const subs = [["claude", "Claude"], ["codex", "Codex"], ["grok", "Grok"], ["agy", "Gemini"], ["muse", "Muse"], ["cursor", "Cursor"], ["copilot", "Copilot"]], pay = [["fireworks", "Fireworks"], ["opencode", "OpenCode"], ["openrouter", "OpenRouter"]];
      const more = { subs: [["kimi", "Kimi"], ["zai", "Z.ai"], ["minimax", "MiniMax"], ["qwen", "Qwen"], ["devin", "Devin"], ["vibe", "Vibe"], ["hermes", "Hermes"], ["kimchi", "Kimchi"]], pay: [["deepseek", "DeepSeek"], ["synthetic", "Synthetic"], ["nvidia", "NVIDIA"], ["alibaba", "Alibaba"], ["tencent", "Tencent"], ["ollama", "Ollama"]] };
      const logos = await host.agentLogos([...subs, ...pay, ...more.subs, ...more.pay].map((x) => x[0]));
      const item = ([id, name], first) => { const b = h("button", "ag" + (first ? " cur" : ""), [h("div", "lg", logos[id] ? [Object.assign(h("img"), { src: logos[id], alt: "" })] : "\u{f06a9}"), h("span", "", name)]); b.onclick = () => { close(); host.terminal(`omarchy-agent-account-add ${id}`); }; return b; };
      const moreBtn = (k, gridEl) => { const b = h("button", "ag", [h("div", "lg", "\u{f01d8}"), h("span", "", tr("agents.more", "More"))]); b.onclick = () => { b.remove(); gridEl.append(...more[k].map((x) => item(x))); }; return b; };
      const g1 = h("div", "ag-grid", subs.map((x, i) => item(x, i === 0))), g2 = h("div", "ag-grid b", pay.map((x) => item(x))); g1.append(moreBtn("subs", g1)); g2.append(moreBtn("pay", g2));
      const col = h("div", "col"); el.append(col);
      if (accounts.length) col.append(hero("\u{f06a9}", tr("agents.title", "Agents"), `${accounts.length} ${accounts.length === 1 ? "ACCOUNT" : "ACCOUNTS"}`), sep(), h("div", "ag-list", accounts.map((a) => h("div", "ag-row", [logos[a.provider] ? Object.assign(h("img"), { src: logos[a.provider], alt: "" }) : null, h("b", "", a.name), h("span", "", a.detail || "")]))), sep(), sec(tr("agents.addTitle", "Add an agent").toUpperCase()), g1, sep(), Object.assign(sec(tr("agents.blockProviders", "USE PAY AS YOU GO")), { className: "sec up" }), g2);
      else col.append(Object.assign(hero("\u{f06a9}", tr("agents.setUpTitle", "Set up your agent"), tr("agents.firstBecomesDefault", "The first one is your default").toUpperCase()), { className: "hero tall" }), sep(), sec(tr("agents.blockSubscriptions", "USE A SUBSCRIPTION")), g1, sep(), Object.assign(sec(tr("agents.blockProviders", "USE PAY AS YOU GO")), { className: "sec up" }), g2); },
  };

  return { open, close, hint, toggle: (id, anchor) => open(id, anchor, { toggle: true }), redraw: () => S.redraw?.(), has: (id) => !!BUILD[id], get opened() { return !!S.id; }, get id() { return S.id; },
    key(e) { if (!S.id) return false; if (e.key === "Escape") { close(); return true; } return S.onKey ? S.onKey(e) !== false || true : true; } };
}
