// Bluetooth for fast.html. unkernel gives the machine a real Linux Bluetooth adapter (hci0) whose radio is
// the browser's Web Bluetooth: an emulated LE controller that reaches the devices the visitor picked in the
// browser's own chooser. In the machine it is plain BlueZ (bluetoothctl; the list is Omarchy's omarchy-bluetooth).
// Limits (unkernel's): Low Energy GATT devices only, Chromium-based browsers, no audio, pairing is the host's.
// host: { vm, unkernel() -> module, sh(cmd, ms) -> stdout, toast(msg), takeFocus(), restoreFocus(), fake }
export function createBluetooth({ el, host }) {
  const S = { opened: false, rows: [], sel: 0, status: "", busy: false, central: null, up: false };
  el.innerHTML = `<div class="card"><div class="head">Bluetooth</div><div class="status"></div><div class="list"></div></div>`;
  const q = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
  function draw() {
    el.querySelector(".status").textContent = S.status; S.sel = Math.max(0, Math.min(S.sel, S.rows.length - 1));
    el.querySelector(".list").replaceChildren(...S.rows.map((r, i) => { const d = document.createElement("div"); d.className = "row" + (i === S.sel ? " sel" : ""); d.dataset.i = i;
      const a = document.createElement("span"); a.textContent = r.label; const b = document.createElement("span"); b.className = "detail"; b.textContent = r.detail || ""; d.append(a, b); return d; }));
  }
  const say = (t) => { S.status = t; draw(); };
  // The adapter and BlueZ, started the first time the panel opens (nothing of it runs before).
  async function bringUp() {
    if (S.up) return true; const u = await host.unkernel();
    if (!host.fake) { const why = u.webBluetoothBlocker(); if (why) { say(`This browser cannot share Bluetooth with the page: ${why}`); return false; }
      if (!(await u.webBluetoothAvailable())) { say("This computer has no Bluetooth adapter the browser can use."); return false; } }
    if (!host.vm.bluetooth?.probed) { say("This machine's kernel has no Bluetooth driver."); return false; }
    if (!S.central) { S.central = host.fake ? new u.FakeGattCentral() : new u.WebBluetoothCentral(); await S.central.init?.(); await host.vm.bluetooth.attach(new u.VirtualLeController({ central: S.central })); }
    say("Starting Bluetooth in the machine…"); const r = (await host.sh("unomarchy-bluetooth-up 2>&1 | tail -1", 60000)).trim();
    if (r === "no-bluez") { S.rows = [{ label: "Install BlueZ", detail: "a few MB, from Arch's packages", install: true }]; say("BlueZ, Linux's Bluetooth software, is not installed in this machine."); return false; }
    if (r !== "ok") { say("Bluetooth did not start in the machine: " + r); return false; }
    S.up = true; return true;
  }
  async function refresh(scan) {
    if (!S.opened) return; S.busy = true; say(scan ? "Scanning…" : "…");
    let list = []; try { list = JSON.parse(await host.sh(`${scan ? "timeout 8 bluetoothctl --timeout 4 scan on >/dev/null 2>&1; " : ""}omarchy-bluetooth list --all --json 2>/dev/null`, 40000)); } catch {}
    S.rows = [{ label: "Add a device…", detail: "the browser asks which", add: true }, ...list.map((d) => ({ label: d.name || d.alias || d.address, detail: d.connected ? "connected" : d.paired ? "paired" : "", dev: d }))];
    S.busy = false; say(list.length ? "Enter connects or disconnects." : "No devices yet. Add one: the browser shows what is nearby.");
  }
  // From a key or a click, with nothing awaited before the chooser: browsers only open it from a user's own action.
  function act() {
    const r = S.rows[S.sel]; if (!r || S.busy) return;
    if (r.install) { S.busy = true; S.rows = []; say("Installing BlueZ…");
      host.sh("sudo pacman -Sy --noconfirm --needed bluez bluez-utils >/tmp/bluez-install.log 2>&1; [ -x /usr/lib/bluetooth/bluetoothd ] && echo ok || tail -2 /tmp/bluez-install.log", 400000).then(async (o) => { S.busy = false;
        if (o.trim() !== "ok") { S.rows = [{ label: "Install BlueZ", detail: "try again", install: true }]; return say("It could not be installed (the machine needs the network): " + o.trim().slice(-140)); }
        if (await bringUp()) await refresh(false); }, () => { S.busy = false; say("The install took too long."); }); return; }
    if (r.add) { let asked; try { asked = host.fake ? Promise.resolve(S.central.add(host.fake)) : S.central.requestDevice(); } catch (e) { asked = Promise.reject(e); }
      S.busy = true; say("Choose a device in the browser's window…"); asked.then(() => { S.busy = false; return refresh(true); }, (e) => { S.busy = false; say(e?.name === "NotFoundError" ? "No device chosen." : "The browser refused: " + (e?.message || e)); }); return; }
    const on = r.dev.connected; S.busy = true; say(`${on ? "Disconnecting from" : "Connecting to"} ${r.label}…`);
    host.sh(`timeout 30 bluetoothctl ${on ? "disconnect" : "connect"} ${q(r.dev.address)} 2>&1 | tail -1`, 40000).then((o) => { S.busy = false; return refresh(false).then(() => { if (/fail|error|not available/i.test(o)) say(o.trim().slice(0, 160)); }); }, () => { S.busy = false; say("That took too long."); });
  }
  async function open() { if (S.opened) return; S.opened = true; el.classList.add("open"); host.takeFocus(); S.rows = []; say("…"); try { if (await bringUp()) await refresh(false); } catch (e) { say("Bluetooth failed: " + (e?.message || e)); } }
  function close() { if (!S.opened) return; S.opened = false; el.classList.remove("open"); host.restoreFocus(); }
  function key(e) { if (e.key === "Escape") close(); else if (e.key === "ArrowDown") { S.sel++; draw(); } else if (e.key === "ArrowUp") { S.sel--; draw(); } else if (e.key === "Enter") act(); else if (e.key === "r" && !S.busy && S.up) refresh(true); }
  el.addEventListener("click", (e) => { const r = e.target.closest(".row"); if (r) { S.sel = +r.dataset.i; draw(); act(); } else if (e.target === el) close(); });
  return { open, close, toggle: () => (S.opened ? close() : open()), key, get opened() { return S.opened; }, state: S };
}
