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
