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

export function browserLifecycle({ out, requestPack, stamp, visible, standby }) {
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
      if (standby?.available()) {
        phase = "standby";
        if (!await standby.start(out)) phase = "failed";
        return;
      }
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
    if (standby?.launch(cmd)) return true;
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

// An opt-in, disposable desktop can prepare a real window on an empty
// workspace. Keep it accessible in the bar even if the shortcut is never used.
export function standbyBrowser(options) {
  const { stamp, now = () => performance.now() } = options;
  const workspace = 9;
  let pending = false, parked = null, deadline = 0, retry;
  const cancel = options.cancel || clearTimeout;
  const schedule = options.schedule || setTimeout;
  function failed() {
    pending = false;
    retry?.();
    return false;
  }
  const available = () => options.tiler.workspace() !== workspace && !options.tiler.occupied().includes(workspace);
  const blank = w => w?.appId === "chromium" && /^(New Tab|Neuer Tab|新标签页) - Chromium$/.test(w.title);
  function preparedWorkspace() {
    if (parked == null) return null;
    const windows = options.tiler.windows().filter(w => w.ws === workspace);
    return windows.length === 1 && windows[0].key === parked && blank(windows[0]) ? workspace : null;
  }
  return {
    available, preparedWorkspace,
    async start(out) {
      if (!available()) return false;
      pending = true;
      deadline = now() + 120000;
      try {
        const answer = await out('pgrep -x chromium >/dev/null && exit 0; setsid -f chromium --new-window </dev/null >/dev/null 2>&1 && echo launched');
        if (answer.trim() !== "launched") return failed();
      } catch { return failed(); }
      return true;
    },
    mount(w) {
      if (w.appId !== "chromium") return;
      if (retry) retry(true); // A localized or still-untitled window also satisfies the early request.
      if (!pending) return;
      pending = false;
      if (!blank(w) || !available() || now() >= deadline) return;
      parked = w.key;
      stamp("standbyMounted");
      return workspace;
    },
    visited() {
      if (options.tiler.workspace() === workspace) parked = null;
    },
    launch(command) {
      if (!/^(?:exec\s+)?(?:\/usr\/bin\/)?(?:chromium|omarchy-launch-browser)$/.test(command.trim())) {
        pending = false;
        parked = null;
        return false;
      }
      if (pending && now() < deadline) {
        // The real window is on its way. Mount on the active workspace.
        pending = false;
        // Retry through the normal launcher if the guest process exits before
        // mapping its window. Never hold a second user request.
        const timer = schedule(() => retry?.(), Math.min(60000, deadline - now()));
        retry = (mounted = false) => {
          cancel(timer);
          retry = null;
          if (!mounted) {
            stamp("standbyRetry");
            options.fallback(command);
          }
        };
        stamp("standbyEarly");
        return true;
      }
      const ready = preparedWorkspace();
      parked = null;
      if (ready == null) return false;
      options.tiler.go(workspace);
      stamp("standbyShown");
      return true;
    }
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
