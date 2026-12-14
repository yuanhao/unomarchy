// The window manager of the page-drawn shell (fast.html): tiling in Hyprland's manner, over wland.
// Not Hyprland: the layout (dwindle), the workspaces and the animations are written here; the numbers
// (gaps 5/10, border 2, easeOutQuint) are Omarchy's defaults and the keys come from its bindings files.

// Normally wait for one interactive configure per surface. A queued
// size supersedes older motion, never the final release or a keyboard resize.
export function resizeFlow(send, timeout = 120) {
  let pending, queued, timer;
  function clear() {
    clearTimeout(timer);
    pending = queued = timer = undefined;
  }
  function issue(size) {
    const current = pending = { ...size };
    timer = setTimeout(flush, timeout);
    // wland can report the configure synchronously inside setTiled.
    current.cause = send(size.w, size.h);
  }
  function flush() {
    const next = queued;
    clear();
    if (next) issue(next);
  }
  return {
    request(w, h, interactive) {
      if (!interactive) {
        clear();
        send(w, h);
      } else if (pending) {
        queued = w === pending.w && h === pending.h ? undefined : {w,h};
      } else issue({w,h});
    },
    finish() {
      const next = queued;
      clear();
      if (next) send(next.w, next.h);
    },
    cancel: clear,
    event(e) {
      if (!pending) return;
      if (e.type === "configure" && e.width === pending.w && e.height === pending.h &&
          (pending.cause === undefined || e.cause === pending.cause)) pending.serial = e.serial;
      if (e.type === "acked" && pending.serial !== undefined &&
          ((e.serial - pending.serial) >>> 0) < 0x80000000) flush();
    }
  };
}

const EDGES_ALL = 15;   // wland's EDGE_TOP | EDGE_BOTTOM | EDGE_LEFT | EDGE_RIGHT
export const GAPS_IN = 5, GAPS_OUT = 10, BORDER = 2;

export function createTiler({ container, paceResize = true, onChange = () => {}, superHeld = (e) => e.altKey }) {
  let wl = null, ws = 1, lastWs = 1, clock = 0;
  const still = { x: -1, y: -1 };   // where the pointer last really moved to
  addEventListener("pointermove", (e) => { still.x = e.clientX; still.y = e.clientY; }, true);
  const wins = new Map();          // key -> { win, frame, ws, floating, sized }
  const spaces = new Map();        // n -> { tree, focus, full: null | { key, mode } }
  const space = (n = ws) => { if (!spaces.has(n)) spaces.set(n, { tree: null, focus: null, full: null }); return spaces.get(n); };
  const leaves = (node, out = []) => { if (!node) return out; if (node.key) out.push(node); else { leaves(node.a, out); leaves(node.b, out); } return out; };
  const findLeaf = (node, key) => leaves(node).find((l) => l.key === key);

  function insert(n, key) {
    const s = space(n), leaf = { key, parent: null };
    if (!s.tree) { s.tree = leaf; return; }
    const at = findLeaf(s.tree, s.focus) || leaves(s.tree).pop(), r = at.rect || { w: 2, h: 1 };
    const split = { dir: r.w >= r.h ? "h" : "v", ratio: 0.5, a: at, b: leaf, parent: at.parent };   // dwindle: split the longer side
    if (!at.parent) s.tree = split; else if (at.parent.a === at) at.parent.a = split; else at.parent.b = split;
    at.parent = leaf.parent = split;
  }
  // Put a window beside another one: the target's box is split along its longer side and the window takes the half named.
  function insertAt(n, key, targetKey, first) {
    const s = space(n), at = findLeaf(s.tree, targetKey), leaf = { key, parent: null }; if (!at) return insert(n, key);
    const r = at.rect || { w: 2, h: 1 }, split = { dir: r.w >= r.h ? "h" : "v", ratio: 0.5, a: first ? leaf : at, b: first ? at : leaf, parent: at.parent };
    if (!at.parent) s.tree = split; else if (at.parent.a === at) at.parent.a = split; else at.parent.b = split;
    at.parent = leaf.parent = split;
  }
  function remove(n, key) {
    const s = space(n), leaf = findLeaf(s.tree, key); if (!leaf) return;
    const p = leaf.parent; if (!p) { s.tree = null; return; }
    const sib = p.a === leaf ? p.b : p.a; sib.parent = p.parent;
    if (!p.parent) s.tree = sib; else if (p.parent.a === p) p.parent.a = sib; else p.parent.b = sib;
  }
  // Hyprland's own arithmetic (measured, compare-hyprland.mjs): the work area shrinks by gaps_out, a
  // node's box is cut at its ratio with no gap, and each window is then inset by gaps_in on the edges
  // it shares with another window (not on the edges of the work area).
  function place(node, r, root = r) {
    if (node.key) { const l = r.x > root.x ? GAPS_IN : 0, t = r.y > root.y ? GAPS_IN : 0, rt = r.x + r.w < root.x + root.w ? GAPS_IN : 0, b = r.y + r.h < root.y + root.h ? GAPS_IN : 0;
      node.rect = { x: r.x + l, y: r.y + t, w: r.w - l - rt, h: r.h - t - b }; return; }
    node.rect = r;
    if (node.dir === "h") { const wa = Math.round(r.w * node.ratio); place(node.a, { x: r.x, y: r.y, w: wa, h: r.h }, root); place(node.b, { x: r.x + wa, y: r.y, w: r.w - wa, h: r.h }, root); }
    else { const ha = Math.round(r.h * node.ratio); place(node.a, { x: r.x, y: r.y, w: r.w, h: ha }, root); place(node.b, { x: r.x, y: r.y + ha, w: r.w, h: r.h - ha }, root); }
  }
  // Only mouse-driven resizes may defer a configure. CSS follows every
  // frame. Each guest window advances at its own commit rate.
  let resizing = false;
  function box(e, r, fullscreen) {
    // Only the tiler sets these frame properties. Floating rectangles mutate
    // in place, so remember their numeric values rather than the object.
    const f = e.frame.style;
    if (e.left !== r.x) { f.left = r.x + "px"; e.left = r.x; }
    if (e.top !== r.y) { f.top = r.y + "px"; e.top = r.y; }
    if (e.width !== r.w) { f.width = r.w + "px"; e.width = r.w; }
    if (e.height !== r.h) { f.height = r.h + "px"; e.height = r.h; }
    if (e.full !== !!fullscreen) { e.full = !!fullscreen; e.frame.classList.toggle("full", e.full); }
    const b = fullscreen ? 0 : BORDER, w = Math.max(40, r.w - 2 * b), h = Math.max(40, r.h - 2 * b), want = `${w}x${h}`;
    if (e.win.host) return;
    if (wl && e.sized !== want) {
      e.sized = want;
      const send = (width, height) => wl.engine.setTiled(e.win.conn, e.win.surface, EDGES_ALL, width, height);
      if (paceResize && resizing) (e.flow ??= resizeFlow(send)).request(w, h, true);
      else {
        e.flow?.cancel();
        send(w, h);
      }
    }
    wl?.engine.setWindowPosition(e.win.conn, e.win.surface, r.x + b, r.y + b);
  }
  // Compound operations publish once, after input focus is settled.
  function layout() { arrange(); onChange(); }
  function arrange() {
    const W = container.clientWidth, H = container.clientHeight, s = space();
    for (const [key, e] of wins) {
      const here = e.ws === ws, shown = here && (!s.full || s.full.key === key || e.floating);
      if (e.shown !== shown) { e.shown = shown; e.frame.style.display = shown ? "" : "none"; try { if (!e.win.host) wl?.engine.setVisible(e.win.conn, e.win.surface, shown); } catch {} }
    }
    if (s.tree) place(s.tree, { x: GAPS_OUT, y: GAPS_OUT, w: W - 2 * GAPS_OUT, h: H - 2 * GAPS_OUT });
    for (const l of leaves(s.tree)) { const e = wins.get(l.key); if (!e) continue;
      if (s.full?.key === l.key) box(e, s.full.mode === "fullscreen" ? { x: 0, y: 0, w: W, h: H } : { x: GAPS_OUT, y: GAPS_OUT, w: W - 2 * GAPS_OUT, h: H - 2 * GAPS_OUT }, s.full.mode === "fullscreen");
      else box(e, l.rect); }
    for (const e of wins.values()) if (e.floating && e.ws === ws) { if (!e.float) { const w = Math.round(W * 0.6), h = Math.round(H * 0.6); e.float = { x: (W - w) >> 1, y: (H - h) >> 1, w, h }; } box(e, e.float); }
    container.classList.toggle("fullscreen", s.full?.mode === "fullscreen");
  }
  let active;
  function highlight(entry) {
    if (active === entry) return;
    active?.frame.classList.remove("active");
    active = entry;
    active?.frame.classList.add("active");
  }
  function focus(key) {
    const e = wins.get(key); if (!e || (!wl && !e.win.host)) return;
    space(e.ws).focus = key; e.stamp = ++clock;
    highlight(e);
    if (e.ws === ws) {
      if (e.win.host) { wl?.input.blur(); e.win.host.focus(); }
      else wl.input.focus(e.win.conn, e.win.surface);
    }
    onChange();
  }
  const current = () => { const k = space().focus; return wins.has(k) && wins.get(k).ws === ws ? k : null; };
  // After a close or a workspace change: the workspace's own focus, else the window focused most recently (Hyprland, measured).
  function refocus() { const s = space(), k = wins.has(s.focus) && wins.get(s.focus).ws === ws ? s.focus : [...wins].filter(([, e]) => e.ws === ws).sort((a, b) => (b[1].stamp || 0) - (a[1].stamp || 0))[0]?.[0]; if (k) focus(k); else { wl?.input.blur(); highlight(null); onChange(); } }

  // ---- the pointer: Omarchy's resize_on_border, SUPER + right button (resize) and SUPER + left button (move) ----
  const span = (p) => (p.dir === "h" ? p.rect.w : p.rect.h);
  const moveSplit = (p, px) => { p.ratio = Math.min(0.9, Math.max(0.1, p.ratio + px / span(p))); };
  const splits = (node, out = []) => { if (node && !node.key) { out.push(node); splits(node.a, out); splits(node.b, out); } return out; };
  const at = (e) => { const r = container.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const GRAB = GAPS_IN + BORDER + 1;   // the gap between two windows and their borders (Hyprland also reaches 8 px outside a border)
  // The splits whose dividing line is under the pointer: one, or two at a corner.
  function bordersAt(pt) { const s = space(); if (s.full || !s.tree) return [];
    return splits(s.tree).filter((p) => { const r = p.rect, line = p.dir === "h" ? r.x + Math.round(r.w * p.ratio) : r.y + Math.round(r.h * p.ratio);
      return p.dir === "h" ? Math.abs(pt.x - line) <= GRAB && pt.y >= r.y && pt.y <= r.y + r.h : Math.abs(pt.y - line) <= GRAB && pt.x >= r.x && pt.x <= r.x + r.w; }); }
  const leafAt = (pt, not) => leaves(space().tree).find((l) => l.key !== not && l.rect && pt.x >= l.rect.x - GAPS_IN && pt.x < l.rect.x + l.rect.w + GAPS_IN && pt.y >= l.rect.y - GAPS_IN && pt.y < l.rect.y + l.rect.h + GAPS_IN);
  function floatAt(pt) {
    let hit;
    for (const [key, e] of wins) {
      const r = e.float;
      if (e.floating && e.ws === ws && r && pt.x >= r.x && pt.x < r.x + r.w && pt.y >= r.y && pt.y < r.y + r.h) hit = key;
    }
    return hit;
  }
  // Hyprland's "smart resizing": the corner of the window nearest the pointer is the one that moves, so each axis
  // takes the split on that side of the window.
  function splitsNear(key, pt) { const leaf = findLeaf(space().tree, key), out = []; if (!leaf?.rect) return out; const r = leaf.rect;
    for (const [dir, first] of [["h", pt.x < r.x + r.w / 2], ["v", pt.y < r.y + r.h / 2]]) { let n = leaf, hit = null, other = null;
      while (n.parent) { const p = n.parent; if (p.dir === dir) { if ((p.b === n) === first) { hit = p; break; } other ||= p; } n = p; }
      if (hit || other) out.push(hit || other); }
    return out; }
  const cursorFor = (list) => (list.length > 1 ? "move" : list[0]?.dir === "h" ? "ew-resize" : list[0]?.dir === "v" ? "ns-resize" : "");
  let drag = null, raf = 0;
  const hold = (e, cursor) => { e.preventDefault(); e.stopPropagation(); container.setPointerCapture(e.pointerId); container.classList.add("dragging"); container.style.cursor = cursor; };
  container.addEventListener("pointerdown", (e) => {
    if (drag) return; const pt = at(e), sup = superHeld(e), fk = floatAt(pt);
    if (sup && (e.button === 0 || e.button === 2)) {
      const k = fk || leafAt(pt)?.key; if (!k || space().full) return; focus(k); const w = wins.get(k);
      if (w.floating) drag = { kind: e.button === 0 ? "float-move" : "float-size", key: k, from: pt, start: { ...w.float } };
      else if (e.button === 0) drag = { kind: "move", key: k, from: pt };
      else { const list = splitsNear(k, pt); if (!list.length) return; drag = { kind: "split", list, from: pt, start: list.map((p) => p.ratio) }; }
      hold(e, drag.kind === "split" ? cursorFor(drag.list) : drag.kind === "float-size" ? "nwse-resize" : "grabbing"); return; }
    if (e.button !== 0 || fk) return; const list = bordersAt(pt); if (!list.length) return;
    drag = { kind: "split", list, from: pt, start: list.map((p) => p.ratio) }; hold(e, cursorFor(list));
  }, true);
  container.addEventListener("pointermove", (e) => {
    const pt = at(e);
    if (!drag) { const c = e.buttons || floatAt(pt) ? "" : cursorFor(bordersAt(pt)); if (container.dataset.edge !== c) { container.dataset.edge = c; container.style.cursor = c; } return; }
    e.preventDefault(); e.stopPropagation(); drag.pt = pt; if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (!drag) return;
      applyDrag(drag);
      if (drag.kind !== "move") {
        resizing = drag.kind === "split" || drag.kind === "float-size";
        try { arrange(); } finally { resizing = false; }
        onChange();
      }
    });
  }, true);
  function applyDrag(d) {
      const dx = d.pt.x - d.from.x, dy = d.pt.y - d.from.y, w = wins.get(d.key);
      if (d.kind === "split") { d.list.forEach((p, i) => { p.ratio = Math.min(0.9, Math.max(0.1, d.start[i] + (p.dir === "h" ? dx : dy) / span(p))); }); }
      else if (d.kind === "float-move" && w) { w.float.x = d.start.x + dx; w.float.y = d.start.y + dy; }
      else if (d.kind === "float-size" && w) { w.float.w = Math.max(80, d.start.w + dx); w.float.h = Math.max(60, d.start.h + dy); }
      else if (d.kind === "move" && w) { w.frame.style.transform = `translate(${dx}px, ${dy}px)`; w.frame.style.zIndex = 5; w.frame.style.opacity = ".85"; }
  }
  const drop = (e) => { if (!drag) return; const d = drag, pt = at(e); drag = null; e.preventDefault(); e.stopPropagation(); container.classList.remove("dragging"); container.style.cursor = ""; container.dataset.edge = "";
    // A quick release may precede the scheduled frame. Consume the last
    // motion now and never let a stale callback act on the next drag.
    if (raf) {
      cancelAnimationFrame(raf); raf = 0;
      if (e.type === "pointerup" && d.kind !== "move") applyDrag(d);
    }
    try { container.releasePointerCapture(e.pointerId); } catch {}
    if (d.kind === "move") { const w = wins.get(d.key); if (w) { w.frame.style.transform = ""; w.frame.style.zIndex = ""; w.frame.style.opacity = ""; }
      const to = e.type === "pointerup" && leafAt(pt, d.key);   // dropped on another window: it moves there, on the half the pointer is over
      // Hyprland (measured): the dragged window has left the layout, so the half is judged on the target's box without it.
      if (w && to) { remove(ws, d.key); const t = space().tree, W = container.clientWidth, H = container.clientHeight; place(t, { x: GAPS_OUT, y: GAPS_OUT, w: W - 2 * GAPS_OUT, h: H - 2 * GAPS_OUT });
        const r = to.rect, first = r.w >= r.h ? pt.x < r.x + r.w / 2 : pt.y < r.y + r.h / 2; insertAt(ws, d.key, to.key, first); } }
    layout();
    for (const e of wins.values()) e.flow?.finish();
  };
  container.addEventListener("pointerup", drop, true); container.addEventListener("pointercancel", drop, true);
  container.addEventListener("contextmenu", (e) => { if (superHeld(e) || drag) { e.preventDefault(); e.stopPropagation(); } }, true);

  const closeWindow = e => e.win.host ? e.win.host.close() : wl.engine.close(e.win.conn, e.win.surface);
  // An early host tile can be mounted before Wayland connects.
  const observer = new ResizeObserver(() => layout());
  const api = {
    onEvent(event) {
      if (event.type !== "configure" && event.type !== "acked") return;
      wins.get(`c${event.conn}s${event.surface}`)?.flow?.event(event);
    },
    attach(w) { wl = w; observer.observe(container); },
    detach() {
      for (const e of wins.values()) e.flow?.cancel();
      wl = null;
    },
    mount(win, target = ws) {
      if (!wl && win.host) observer.observe(container);
      const frame = document.createElement("div"); frame.className = "tile in"; frame.append(win.element); container.append(frame);
      frame.addEventListener("pointerdown", () => focus(win.key), true);
      // follow_mouse = 1, as in Omarchy's input.lua: the focus follows the pointer when the pointer moves. When a
      // window moves under a pointer that is still (leaving fullscreen, a close, a new window), the browser also
      // reports an "enter"; that one must not take the focus, as it does not in Hyprland.
      frame.addEventListener("pointerenter", (e) => { if (e.clientX !== still.x || e.clientY !== still.y) focus(win.key); });
      frame.addEventListener("animationend", () => frame.classList.remove("in"), { once: true });
      const entry = { win, frame, ws: target, floating: false };
      wins.set(win.key, entry);
      insert(target, win.key); space(target).full = null;
      if (target !== ws) {
        box(entry, { x: GAPS_OUT, y: GAPS_OUT, w: container.clientWidth - 2 * GAPS_OUT, h: container.clientHeight - 2 * GAPS_OUT });
        layout();
        return;
      }
      if (wl || win.host) { arrange(); focus(win.key); } else layout();
    },
    unmount(win) {
      const e = wins.get(win.key); if (!e) return; e.flow?.cancel(); wins.delete(win.key);
      if (!e.floating) remove(e.ws, win.key);
      const s = space(e.ws); if (s.full?.key === win.key) s.full = null; if (s.focus === win.key) s.focus = null;
      e.frame.classList.add("out"); setTimeout(() => e.frame.remove(), 130);   // windowsOut: 1.19 tenths of a second
      if (active === e) highlight(null);
      if (e.ws === ws) { arrange(); refocus(); } else layout();
    },
    layout,
    workspace: () => ws,
    hasWindows() { for (const e of wins.values()) if (e.ws === ws) return true; return false; },
    occupied: () => [...new Set([...wins.values()].map((e) => e.ws))],
    // The window handed over at mount is as it was then: the title and app id of now are in wland's own list.
    windows: () => { const live = new Map(); try { for (const w of wl?.windows?.() || []) live.set(w.key, w); } catch {} return [...wins].map(([key, e]) => { const w = live.get(key) || e.win; return { key, ws: e.ws, title: w.title ?? e.win.title, appId: w.appId || e.win.appId, focused: key === current() }; }); },
    go(n) { if (n === ws || n < 1 || n > 10) return; lastWs = ws; ws = n; container.dataset.dir = n > lastWs ? "next" : "prev"; arrange(); refocus(); },
    goRelative(d) { api.go(((ws - 1 + d + 10) % 10) + 1); },
    goPrevious() { api.go(lastWs); },
    moveTo(n, follow = true) { const k = current(), e = wins.get(k); if (!e || n === e.ws) return;
      if (!e.floating) remove(e.ws, k); const s = space(e.ws); if (s.full?.key === k) s.full = null; s.focus = null;
      e.ws = n; if (!e.floating) insert(n, k); space(n).focus = k; if (follow) api.go(n); else { arrange(); refocus(); } },
    close() { const e = wins.get(current()); if (e) closeWindow(e); },
    closeAll() { for (const e of [...wins.values()]) closeWindow(e); },
    fullscreen(mode) { const s = space(), k = current(); if (!k) return; s.full = s.full?.key === k && s.full.mode === mode ? null : { key: k, mode }; layout(); },
    toggleSplit() { const l = findLeaf(space().tree, current()); if (l?.parent) { l.parent.dir = l.parent.dir === "h" ? "v" : "h"; layout(); } },
    toggleFloating() { const k = current(), e = wins.get(k); if (!e) return; e.floating = !e.floating; e.frame.classList.toggle("floating", e.floating);
      if (e.floating) remove(ws, k); else { e.float = null; insert(ws, k); } arrange(); focus(k); },
    // The window in a direction: the one sharing the longest stretch of the facing edge; when two tie,
    // the one focused most recently. (Measured against Hyprland 0.57.2 by compare-hyprland.mjs: from a
    // full-height window, "right" goes to whichever of the two right-hand windows had the focus last.)
    neighbor(d) { const s = space(), from = findLeaf(s.tree, current()); if (!from) return null;
      const a = from.rect, horiz = d === "l" || d === "r"; let best = null, bo = 0, bt = -1;
      for (const l of leaves(s.tree)) { if (l === from) continue; const b = l.rect;
        const facing = d === "l" ? b.x + b.w <= a.x : d === "r" ? b.x >= a.x + a.w : d === "u" ? b.y + b.h <= a.y : b.y >= a.y + a.h; if (!facing) continue;
        const dist = d === "l" ? a.x - (b.x + b.w) : d === "r" ? b.x - (a.x + a.w) : d === "u" ? a.y - (b.y + b.h) : b.y - (a.y + a.h); if (dist > GAPS_IN * 2 + 1) continue;
        const overlap = horiz ? Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) : Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x); if (overlap <= 0) continue;
        const t = wins.get(l.key)?.stamp || 0; if (overlap > bo || (overlap === bo && t > bt)) { best = l; bo = overlap; bt = t; } }
      return best; },
    focusDir(d) { const to = api.neighbor(d); if (to) focus(to.key); },
    swapDir(d) { const k = current(), from = findLeaf(space().tree, k), to = api.neighbor(d); if (!from || !to) return;
      from.key = to.key; to.key = k; arrange(); focus(k); },
    cycle(d = 1) { const ks = [...wins].filter(([, e]) => e.ws === ws).map(([k]) => k); if (ks.length < 2) return; focus(ks[(ks.indexOf(current()) + d + ks.length) % ks.length]); },
    // Hyprland's resize by a relative amount, as measured in Omarchy (dwindle): the nearest split along that axis
    // moves by that many pixels, whichever of its two sides the focused window is on.
    resize(dx, dy) { const k = current(), e = wins.get(k); if (!e) return;
      if (e.floating && e.float) { e.float.w = Math.max(80, e.float.w + dx); e.float.h = Math.max(60, e.float.h + dy); layout(); return; }
      for (const [want, px] of [["h", dx], ["v", dy]]) { if (!px) continue; let n = findLeaf(space().tree, k);
        while (n?.parent && n.parent.dir !== want) n = n.parent; const p = n?.parent; if (p) moveSplit(p, px); }
      layout(); },
    focusKey: focus, frame: (k) => wins.get(k)?.frame || null,
  };
  return api;
}

// Omarchy's bindings files, read as they are: o.bind("SUPER + W", "Close window", ...). The key
// combinations and their descriptions are Omarchy's; what each does on this page is in `actions`
// below, keyed by Omarchy's own description. A binding with no action here is listed as not done.
const CODES = { RETURN: "Enter", SPACE: "Space", TAB: "Tab", LEFT: "ArrowLeft", RIGHT: "ArrowRight", UP: "ArrowUp", DOWN: "ArrowDown", HOME: "Home", DELETE: "Delete", ESCAPE: "Escape", BACKSPACE: "Backspace",
  COMMA: "Comma", PERIOD: "Period", SLASH: "Slash", SEMICOLON: "Semicolon", PRINT: "PrintScreen", "CODE:20": "Minus", "CODE:21": "Equal", "CODE:34": "BracketLeft", "CODE:35": "BracketRight", "CODE:49": "Backquote" };
// `rest` is the binding's third argument as written (a command string, a table such as { menu = "root" },
// or a Hyprland dispatcher), for the page to decide what the key does.
export function parseBindings(lua, file) {
  const out = [];
  for (const m of lua.matchAll(/^\s*o\.bind\("([^"]+)"(?:\s*\.\.\s*keyboard\.key\("(\w+)"\))?,\s*"([^"]+)",\s*(.*)$/gm)) {
    const combo = m[1] + (m[2] || ""), parts = combo.split("+").map((s) => s.trim().toUpperCase()), key = parts.pop(), mods = new Set(parts);
    const code = CODES[key] || (/^[A-Z]$/.test(key) ? "Key" + key : /^[0-9]$/.test(key) ? "Digit" + key : /^F\d{1,2}$/.test(key) ? key : null);
    out.push({ combo, desc: m[3], mods, code, file, rest: m[4].trim() });   // code null: a mouse or media key, not handled here
  }
  return out;
}
export function workspaceBindings() {   // the loop in bindings/tiling.lua: for workspace = 1, 10
  const out = [];
  for (let n = 1; n <= 10; n++) { const d = String(n % 10);
    out.push({ combo: `SUPER + ${d}`, desc: `Switch to workspace ${n}`, mods: new Set(["SUPER"]), code: "Digit" + d, file: "tiling.lua", n });
    out.push({ combo: `SUPER + SHIFT + ${d}`, desc: `Move window to workspace ${n}`, mods: new Set(["SUPER", "SHIFT"]), code: "Digit" + d, file: "tiling.lua", n });
    out.push({ combo: `SUPER + SHIFT + ALT + ${d}`, desc: `Move window silently to workspace ${n}`, mods: new Set(["SUPER", "SHIFT", "ALT"]), code: "Digit" + d, file: "tiling.lua", n }); }
  return out;
}
// Does this key event press this binding? SUPER is the Meta key (Cmd on a Mac). A browser keeps
// some of those for itself (Cmd+W, Cmd+Q, Cmd+T, Cmd+Space), so with altSuper the Option/Alt key
// also stands for SUPER in bindings that have no ALT of their own. A real ALT binding wins.
// Which key is SUPER. Default: Alt (Option on a Mac), and only Alt, because the browser keeps the real
// one for itself (Cmd+W closes the tab; on Linux and Windows the system takes the Super key). The two keys
// swap roles: a binding's own ALT is then the Meta key (Cmd), so SUPER+ALT+SPACE is still Option+Cmd+Space.
// metaSuper (?super=cmd): the natural mapping, Meta is SUPER and Alt is ALT.
export function matches(b, e, metaSuper) {
  if (!b.code || e.code !== b.code) return 0;
  const S = b.mods.has("SUPER"), A = b.mods.has("ALT"), C = b.mods.has("CTRL"), H = b.mods.has("SHIFT");
  if (e.shiftKey !== H || e.ctrlKey !== C) return 0;
  const superDown = metaSuper ? e.metaKey : e.altKey, altDown = metaSuper ? e.altKey : e.metaKey;
  return superDown === S && altDown === A ? 1 : 0;
}
