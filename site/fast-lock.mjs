// Omarchy's lock screen and screensaver, drawn by the page for fast.html.
// The lock is plugins/lock/LockView.qml: the wallpaper blurred, one field in the middle (381 x 67, a 3 px border), the
// password as dots, a shake on a wrong one. The password is the machine's: the user's, checked by the machine itself.
// A machine whose user has no password (the image's state until one is set from the sudo mark) unlocks on Enter, and says so.
// The screensaver is Omarchy's logo (~/.config/omarchy/branding/screensaver.txt, the file Appearance > Branding edits)
// with text effects of the page's own: Omarchy's is a layer-shell program, and this display has no layer shell.
// Idle: the screensaver after shell.json's idle.screensaver seconds and the lock after idle.lock, unless Stay Awake is on,
// sound is playing, or the toggle for either is off.

export function createLock({ host }) {
  const el = document.createElement("div"); el.id = "lock"; el.innerHTML = `<div class="bg"></div><div class="field"><span class="dots"></span><span class="ph"></span></div><button class="go" type="button" aria-label="Unlock">\u{f061}</button><input class="tin" type="password" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go" aria-hidden="true" tabindex="-1">`;
  const sv = document.createElement("canvas"); sv.id = "saver"; document.body.append(el, sv);
  const field = el.querySelector(".field"), dots = el.querySelector(".dots"), ph = el.querySelector(".ph");
  let locked = false, text = "", busy = false, failure = "", fails = 0, noPassword = false;
  // A touch screen has no keys until an input has the focus, and its keyboard may send text without key events: a touch on the lock
  // gives the focus to a hidden input (the keyboard comes up), what lands in it is taken as typed, and an arrow button stands in for Enter.
  const tin = el.querySelector(".tin"), go = el.querySelector(".go"), touchy = () => matchMedia("(pointer: coarse)").matches;
  el.addEventListener("pointerup", (e) => { if (!locked || e.pointerType === "mouse") return; if (e.target === go) { e.preventDefault(); return void submit(); } tin.focus({ preventScroll: true }); });
  go.addEventListener("click", (e) => { e.preventDefault(); if (locked) submit(); });
  tin.addEventListener("input", () => { if (!locked || busy) return void (tin.value = ""); if (tin.value) { text += tin.value; tin.value = ""; failure = ""; draw(); } });
  tin.addEventListener("beforeinput", (e) => { if (locked && !busy && e.inputType === "deleteContentBackward" && !tin.value) { text = text.slice(0, -1); draw(); } });

  // ---- the lock ----
  const draw = () => { dots.textContent = "●".repeat(text.length); ph.style.display = text.length ? "none" : "";
    ph.textContent = busy ? host.t("lock.checking", "Checking…") : failure || (noPassword ? (touchy() ? "No password set: tap the arrow" : "No password set: press Enter") : host.t("lock.enterPassword", "Enter Password"));
    ph.className = "ph" + (busy ? " busy" : failure ? " err" : ""); field.classList.toggle("err", !!failure && !busy); };
  const lock = async () => { if (locked) return; stopSaver(); locked = true; text = ""; failure = ""; fails = 0; host.store.set("locked", "1");
    el.querySelector(".bg").style.backgroundImage = host.wallpaper(); el.classList.add("on"); draw();
    noPassword = !(await host.hasPassword().catch(() => true)); draw(); };
  const unlock = () => { locked = false; text = ""; tin.blur(); host.store.set("locked", "0"); el.classList.remove("on"); touch(); };
  const submit = async () => { if (busy) return; const pw = text; text = "";
    if (noPassword) return unlock(); if (!pw) return draw();
    busy = true; draw(); let ok = false; try { ok = await host.checkPassword(pw); } catch {} busy = false;
    if (ok) return unlock(); fails++; failure = host.t("lock.authenticationFailed", "Authentication failed (%1)").replace("%1", String(fails)); draw();
    field.classList.remove("shake"); void field.offsetWidth; field.classList.add("shake"); };
  const lockKey = (e) => { e.preventDefault(); e.stopPropagation(); if (e.type !== "keydown" || busy) return;
    if (e.key === "Enter") return submit(); if (e.key === "Escape" || (e.ctrlKey && e.key === "u")) text = ""; else if (e.key === "Backspace") text = text.slice(0, -1);
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { if (e.repeat) return; text += e.key; failure = ""; } draw(); };

  // ---- the screensaver ----
  let saver = null;
  const EFFECTS = ["decrypt", "rain", "beam"], GLYPHS = "█▓▒░▄▀■□▪▫<>/\\|=+*#%&$@01";
  const startSaver = async (force) => { if (saver || locked) return; if (!force && (await host.saverOff().catch(() => false))) return;
    const logo = (await host.logo().catch(() => "")).replace(/\s+$/, "") || "unomarchy", lines = logo.split("\n"), cols = Math.max(...lines.map((l) => [...l].length)), cells = [];
    lines.forEach((l, y) => [...l].forEach((ch, x) => { if (ch !== " ") cells.push({ x, y, ch, at: 0 }); }));
    const g = sv.getContext("2d"), k = devicePixelRatio || 1, st = getComputedStyle(document.documentElement), fg = st.getPropertyValue("--foreground").trim() || "#ddd", ac = st.getPropertyValue("--accent").trim() || "#7aa2f7";
    const fit = () => { sv.width = Math.round(innerWidth * k); sv.height = Math.round(innerHeight * k); }; fit(); sv.classList.add("on");
    saver = { n: 0, t0: performance.now(), raf: 0, born: performance.now(), fit }; addEventListener("resize", fit);
    const plan = () => { const kind = EFFECTS[saver.n % EFFECTS.length]; saver.kind = kind; saver.t0 = performance.now(); for (const c of cells) c.at = kind === "decrypt" ? 400 + Math.random() * 2600 : kind === "rain" ? c.x * 14 + Math.random() * 900 + c.y * 60 : c.x * 26 + (c.y % 2) * 120; saver.len = Math.max(...cells.map((c) => c.at)) + 700; };
    plan();
    const frame = (now) => { if (!saver) return; const t = now - saver.t0, hold = 5200, fade = 900, total = saver.len + hold + fade; if (t > total) { saver.n++; plan(); }
      const W = sv.width, H = sv.height, cw = Math.min(W * 0.86 / cols, H * 0.5 / lines.length / 2.05), chh = cw * 2.05, ox = (W - cols * cw) / 2, oy = (H - lines.length * chh) / 2;
      g.fillStyle = "#000"; g.fillRect(0, 0, W, H); g.font = `${Math.floor(chh * 0.98)}px "JetBrainsMono Nerd Font", "JetBrains Mono", monospace`; g.textBaseline = "top";
      const out = t > saver.len + hold ? 1 - Math.min(1, (t - saver.len - hold) / fade) : 1;
      for (const c of cells) { const d = t - c.at; if (d < 0 && saver.kind !== "decrypt") continue; let ch = c.ch, col = fg, a = out, y = oy + c.y * chh;
        if (saver.kind === "decrypt") { if (d < 0) { if (Math.random() < 0.7) continue; ch = GLYPHS[(Math.random() * GLYPHS.length) | 0]; col = ac; a *= 0.45; } else if (d < 260) col = "#fff"; }
        else if (saver.kind === "rain") { if (d < 420) { y -= (1 - d / 420) ** 2 * H * 0.5; col = ac; } }
        else if (d < 300) { col = "#fff"; g.shadowColor = ac; g.shadowBlur = 14 * k; }
        g.globalAlpha = a; g.fillStyle = col; g.fillText(ch, ox + c.x * cw, y); g.shadowBlur = 0; }
      g.globalAlpha = 1; saver.raf = requestAnimationFrame(frame); };
    saver.raf = requestAnimationFrame(frame); };
  const stopSaver = () => { if (!saver) return; cancelAnimationFrame(saver.raf); removeEventListener("resize", saver.fit); saver = null; sv.classList.remove("on"); touch(); };

  // ---- input while either is up, and the idle clock ----
  let last = Date.now(); const touch = () => { last = Date.now(); };
  const onKey = (e) => { touch(); if (saver) { e.preventDefault(); e.stopPropagation(); if (e.type === "keydown" && performance.now() - saver.born > 400) stopSaver(); return; } if (locked) lockKey(e); };
  const onPointer = (e) => { touch(); if (saver) { if (e.type !== "pointermove" || performance.now() - saver.born > 1200) { if (e.type !== "pointermove") { e.preventDefault(); e.stopPropagation(); } stopSaver(); } return; } if (locked && !el.contains(e.target)) { e.preventDefault(); e.stopPropagation(); } };
  for (const t of ["keydown", "keyup", "keypress"]) addEventListener(t, onKey, true);
  for (const t of ["pointerdown", "pointermove", "wheel"]) addEventListener(t, onPointer, true);
  setInterval(async () => { const idle = (Date.now() - last) / 1000, cfg = host.idle(); if (document.hidden || (!cfg.screensaver && !cfg.lock) || idle < Math.min(cfg.screensaver || 1e9, cfg.lock || 1e9)) return;
    if (await host.awake().catch(() => false)) return touch();
    if (cfg.lock && idle >= cfg.lock && !locked) return lock(); if (cfg.screensaver && idle >= cfg.screensaver && !saver && !locked) startSaver(false); }, 5000);
  if (host.store.get("locked", "0") === "1") lock();
  return { lock, unlock, screensaver: startSaver, stop: stopSaver, get locked() { return locked; }, get saving() { return !!saver; }, touch };
}
