// The theme and background picker (Omarchy's omarchy.image-picker panel), drawn by the page for fast.html.
// Omarchy's own: the rows (omarchy-theme-switcher / omarchy-theme-bg-switcher --print-rows) and what a
// pick runs (omarchy-theme-set NAME, omarchy-theme-bg-set PATH), as ImagePicker.qml does. The look follows
// Omarchy's carousel by its numbers (sizes, overlap, slant); it is drawn by this page.
// host: { sh(cmd) -> stdout, bytes(path) -> Uint8Array | null, detach(cmd), takeFocus(), restoreFocus(), toast(msg) }
export function createPicker({ el, host }) {
  const S = { opened: false, source: "", rows: [], shown: [], sel: 0, filter: "", urls: new Map(), serial: 0 };
  const q = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'", nameOf = (p) => p.split("/").pop().replace(/\.[^.]+$/, ""), title = (p) => nameOf(p).replace(/^\d+-/, "").replace(/[-_]+/g, " ");
  const MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", bmp: "image/bmp" };
  el.innerHTML = `<div class="strip"></div><div class="cap"><span class="name"></span><span class="hint"></span></div>`;
  const strip = el.querySelector(".strip");
  async function picture(path) { if (S.urls.has(path)) return S.urls.get(path); const m = MIME[path.split(".").pop().toLowerCase()]; if (!m) return ""; const p = host.bytes(path).then((b) => (b ? URL.createObjectURL(new Blob([b], { type: m })) : ""), () => ""); S.urls.set(path, p); return p; }
  // Omarchy's carousel (ImagePicker.qml): the chosen preview 768x475, its neighbours as slanted slices 108x432 that overlap by 30.
  function draw() {
    const n = S.shown.length; S.sel = Math.max(0, Math.min(S.sel, n - 1)); const R = Math.max(1, Math.min(16, Math.ceil((innerWidth - 768) / (2 * 78)) + 1)), from = Math.max(0, S.sel - R), to = Math.min(n, S.sel + R + 1);
    strip.replaceChildren(...S.shown.slice(from, to).map((r, k) => { const i = from + k, c = document.createElement("div"), im = document.createElement("div"); c.className = "pic" + (i === S.sel ? " cur" : ""); c.dataset.i = i; c.style.zIndex = i === S.sel ? 100 : 50 - Math.abs(i - S.sel); c.append(im); const serial = S.serial;
      picture(r.thumb).then((u) => { if (u && serial === S.serial) im.style.backgroundImage = `url(${u})`; }); return c; }));
    strip.style.transform = `translateX(${((to - 1 - S.sel) - (S.sel - from)) * 39}px)`;   // keep the chosen one in the middle when one side has fewer slices
    el.querySelector(".name").textContent = n ? title(S.shown[S.sel].path) : `Nothing matches “${S.filter}”`; el.querySelector(".hint").textContent = S.filter;
  }
  const refilter = () => { const f = S.filter.toLowerCase(); S.shown = S.rows.filter((r) => !f || title(r.path).toLowerCase().includes(f)); S.serial++; draw(); };
  async function open(source) {
    S.source = source === "backgrounds" ? "backgrounds" : "themes"; S.filter = ""; S.rows = []; S.shown = []; S.opened = true; el.classList.add("open"); host.takeFocus(); draw(); el.querySelector(".name").textContent = "…";
    const [rows, current] = await Promise.all([host.sh(S.source === "themes" ? "omarchy-theme-switcher --print-rows" : "omarchy-theme-bg-switcher --print-rows"), host.sh(S.source === "themes" ? "cat ~/.local/state/omarchy/current/theme.name" : "readlink -f ~/.local/state/omarchy/current/background")]);
    S.rows = rows.split("\n").filter(Boolean).map((l) => { const f = l.split("\t"); return { path: f[0], thumb: f[1] || f[0] }; });
    const cur = current.trim(); S.sel = Math.max(0, S.rows.findIndex((r) => (S.source === "themes" ? nameOf(r.path) === cur : r.path === cur))); if (S.opened) refilter();
  }
  function close() { if (!S.opened) return; S.opened = false; el.classList.remove("open"); host.restoreFocus(); }
  function apply() { const r = S.shown[S.sel]; if (!r) return; close(); host.detach(S.source === "themes" ? `omarchy-theme-set ${q(nameOf(r.path))}` : `omarchy-theme-bg-set ${q(r.path)}`); }
  function key(e) {
    if (e.key === "Escape") { if (S.filter) { S.filter = ""; refilter(); } else close(); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") { S.sel--; draw(); } else if (e.key === "ArrowRight" || e.key === "ArrowDown") { S.sel++; draw(); }
    else if (e.key === "Enter") apply(); else if (e.key === "Backspace") { S.filter = S.filter.slice(0, -1); S.sel = 0; refilter(); }
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { S.filter += e.key; S.sel = 0; refilter(); }
  }
  strip.addEventListener("click", (e) => { const c = e.target.closest(".pic"); if (!c) return; if (+c.dataset.i === S.sel) apply(); else { S.sel = +c.dataset.i; draw(); } });
  el.addEventListener("pointerdown", (e) => { if (e.target === el) close(); });
  el.addEventListener("wheel", (e) => { e.preventDefault(); S.sel += Math.sign(e.deltaY || e.deltaX); draw(); }, { passive: false });
  return { open, close, key, get opened() { return S.opened; }, state: S };
}
