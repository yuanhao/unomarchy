// Scheduling and guest probes shared by app-grid, key binding and web app launches.
export function warmDelay({ warm, phone, memory, hostMemory, connection, cached }) {
  if (warm === "0") return null;
  if (warm !== "1" && (phone || memory < 1536 || hostMemory <= 2 || connection?.saveData ||
      ["slow-2g", "2g", "3g"].includes(connection?.effectiveType))) return null;
  if (hostMemory <= 4 || memory < 2048) return 6000;
  return cached ? 400 : 2000;
}

const eligible = `command -v chromium >/dev/null || exit 0
pgrep -x chromium >/dev/null && exit 0
b=$(omarchy-cmd-default-browser 2>/dev/null)
grep -qsi '^Exec=.*chromium' ~/.local/share/applications/"$b" /usr/share/applications/"$b" && echo eligible`;
const promote = 'sudo -n renice -n 0 -p $(pgrep -x chromium) >/dev/null 2>&1 || true';
// SingletonSocket is Chromium's signal that another process can forward a launch.
// It does not imply first paint. Bound the probe and restore priority even on timeout.
const start = `pgrep -x chromium >/dev/null && exit 0
setsid -f nice -n 10 chromium --no-startup-window --keep-alive-for-test >/dev/null 2>&1 </dev/null
for ((i=0;i<60;i++)); do
  if [ -S ~/.config/chromium/SingletonSocket ] && pgrep -x chromium >/dev/null; then
    echo ready
    break
  fi
  sleep .5
done
${promote}`;

export function browserLifecycle({ out, requestPack, stamp, visible }) {
  let phase = "idle", demanded = false, packRequested = false;
  function prepare() {
    if (!packRequested) packRequested = requestPack();
  }
  async function warm() {
    if (phase !== "idle" || demanded || !visible()) return;
    phase = "checking";
    try {
      const result = await out(eligible);
      if (demanded || !visible() || result.trim() !== "eligible") {
        phase = "skipped";
        return;
      }
      prepare();
      phase = "starting";
      stamp("warmStart");
      const status = await out(start, 60000);
      phase = status.trim() === "ready" ? "ready" : "unconfirmed";
      stamp(phase === "ready" ? "warm" : "warmUnconfirmed");
    } catch { phase = "failed"; }
  }
  function launch(cmd) {
    if (!/(?:^|[\s/'"])(?:chromium|omarchy-launch-(?:or-focus-)?(?:browser|webapp))(?:$|[\s'"])/i.test(cmd)) return;
    prepare();
    if (demanded) return;
    demanded = true;
    stamp("browserRequested");
    if (phase === "starting") void out(promote).catch(() => {});
  }
  return { warm, launch, get phase() { return phase; } };
}

// Wland advertises fractional scales in units of 1/120. Never undersample at 1x.
export function renderScale(dpr, percent) {
  if (![60,70,85].includes(+percent)) return dpr;
  return Math.min(dpr, Math.max(1, Math.round(dpr * +percent * 1.2) / 120));
}

// Collapse bursts without losing a change that arrives during an async guest read.
export function serialized(fn) {
  let active, dirty;
  return () => {
    if (active) { dirty = true; return active; }
    active = Promise.resolve().then(async () => {
      try {
        do { dirty = false; await fn(); } while (dirty);
      } finally { active = null; }
    });
    return active;
  };
}

// A downsized Chromium tile can retain its original GPU buffer. Clip the buffer
// to the tile, avoiding repeated style writes when wland resets the CSS dimensions.
export function cropCanvas(c, k) {
  const w = parseFloat(c.style.width), h = parseFloat(c.style.height);
  if (!(w > 0 && h > 0)) return false;
  const mine = c._crop && Math.abs(w - c._crop.w) < .01 && Math.abs(h - c._crop.h) < .01;
  const box = mine ? c._box : (c._box = { w, h });
  const fullW = c.width / k, fullH = c.height / k;
  if (fullW - box.w > 2 || fullH - box.h > 2) {
    const cw = Math.max(fullW, box.w), ch = Math.max(fullH, box.h);
    const clip = `inset(0px ${Math.max(0, cw - box.w)}px ${Math.max(0, ch - box.h)}px 0px)`;
    if (mine && c._crop.w === cw && c._crop.h === ch && c.style.clipPath === c._crop.applied) return false;
    if (w !== cw) c.style.width = cw + "px";
    if (h !== ch) c.style.height = ch + "px";
    // CSSOM may shorten the serialized inset. Compare to the value read back.
    if (clip !== c._crop?.clip || c.style.clipPath !== c._crop.applied) c.style.clipPath = clip;
    c._crop = { w: cw, h: ch, clip, applied: c.style.clipPath };
    return true;
  }
  if (c._crop) {
    c._crop = null;
    c.style.clipPath = "";
    if (mine) { c.style.width = box.w + "px"; c.style.height = box.h + "px"; }
  }
  return false;
}

// One bounded startup delay. The launcher can request fresh metadata at any
// point, including before the initial application list has finished loading.
export function launcherRefresh(enabled, schedule = setTimeout, cancel = clearTimeout) {
  let demanded = false, timer, pending;
  function flush() {
    if (!pending) return;
    const run = pending;
    pending = undefined;
    cancel(timer);
    run();
  }
  return {
    demand() { demanded = true; flush(); },
    start({ versions, icons, cached }) {
      if (!enabled || demanded) {
        versions();
        icons();
        return;
      }
      pending = () => {
        versions();
        if (cached) icons();
      };
      timer = schedule(flush, 30000);
      if (!cached) icons();
    }
  };
}
