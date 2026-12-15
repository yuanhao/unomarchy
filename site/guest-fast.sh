# Runs inside the machine, as the user, once per boot, for the page-drawn shell (fast.html).
# No compositor and no Omarchy shell are started: the page draws the windows, the bar and the menu.
# What Omarchy's own scripts ask of Hyprland and of its shell is passed to the page by two stand-ins.
export OMARCHY_PATH=/usr/share/omarchy XDG_RUNTIME_DIR=/run/user/1000 LANG=C.UTF-8
export PATH=$HOME/.unomarchy-fast-bin:$HOME/.unomarchy-bin:/usr/share/omarchy/bin:$PATH
sudo mkdir -p $XDG_RUNTIME_DIR; sudo chown user $XDG_RUNTIME_DIR; chmod 700 $XDG_RUNTIME_DIR
[ -e ~/.local/state/unomarchy/home-ready ] || echo "unomarchy: this image's home was not prepared (build-arch.sh does it)"
B=~/.unomarchy-fast-bin; rm -rf $B; mkdir -p $B ~/.unomarchy-bin
# omarchy-shell [-q] target method [args]: Omarchy's scripts reach its shell through this one command.
cat > $B/omarchy-shell <<'EOX'
#!/bin/sh
q=0; [ "$1" = -q ] && { q=1; shift; }
if [ $q = 1 ]; then shell-page "$@" >/dev/null 2>&1; exit 0; fi
exec shell-page "$@"
EOX
# hyprctl: answered by the page, which is the window manager here.
# Sound. The machine's card is plain ALSA with no udev to announce it, so PipeWire is told about it directly; WirePlumber
# routes to it and pipewire-pulse is what Chromium and the players talk to. Run again by the page once addon.txz is unpacked.
cat > $B/unomarchy-sound-up <<'SND'
#!/bin/sh
[ -x /usr/bin/pipewire-pulse ] && [ -e /dev/snd/pcmC0D0p ] || exit 0
pgrep -x pipewire-pulse >/dev/null && exit 0
mkdir -p ~/.config/pipewire/pipewire.conf.d
cat > ~/.config/pipewire/pipewire.conf.d/10-unomarchy.conf <<'C'
context.objects = [
  { factory = adapter
    args = {
      factory.name     = api.alsa.pcm.sink
      node.name        = "speakers"
      node.description = "Speakers"
      media.class      = "Audio/Sink"
      api.alsa.path    = "hw:0,0"
      priority.session = 2000
      priority.driver  = 2000
    }
  }
]
C
pgrep -x pipewire >/dev/null || setsid -f pipewire >/tmp/pipewire.log 2>&1 </dev/null
sleep 1
pgrep -x wireplumber >/dev/null || setsid -f wireplumber >/tmp/wireplumber.log 2>&1 </dev/null
setsid -f pipewire-pulse >/tmp/pipewire-pulse.log 2>&1 </dev/null
SND
chmod +x $B/unomarchy-sound-up
printf '#!/bin/sh\nexec hypr-page "$@"\n' > $B/hyprctl
# Omarchy starts programs through systemd and uwsm; there is no systemd session in this machine.
cat > $B/systemd-run <<'EOX'
#!/bin/sh
while [ $# -gt 0 ]; do case "$1" in --) shift; break ;; -p|-u|-E|-M|-H|-G|-S|-d|-t) shift 2 ;; -*) shift ;; *) break ;; esac; done
[ $# -gt 0 ] || exit 0
exec setsid -f "$@" >/dev/null 2>&1
EOX
printf '#!/bin/sh\nwhile [ $# -gt 0 ]; do case "$1" in --) shift; break ;; -p|-u|-s|-t|-a) shift 2 ;; -*) shift ;; *) break ;; esac; done\nexec "$@"\n' > $B/uwsm-app
# One terminal server: a new terminal is a window of a program that is already running.
cat > $B/foot <<'EOX'
#!/bin/sh
for a in "$@"; do case "$a" in -e|--) break ;; -s|--server*|-c|--config*|-C|--check-config|-f|--font*|-p|--print-pid*|-v|--version|-h|--help) exec /usr/bin/foot "$@" ;; esac; done
# A terminal server keeps the look it started with. After a change of theme or of foot's settings it is
# started again, once none of its windows are open; until then a new terminal is a program of its own.
S="$XDG_RUNTIME_DIR/foot-$WAYLAND_DISPLAY.sock"; T="$XDG_RUNTIME_DIR/foot-server.stamp"; stale=0
for f in "$HOME/.config/foot/foot.ini" "$HOME/.local/state/omarchy/current/theme/foot.ini" "$HOME/.local/state/omarchy/current/theme"; do [ "$f" -nt "$T" ] && stale=1; done
if [ $stale = 1 ] && [ -S "$S" ]; then
  pgrep -x footclient >/dev/null && exec /usr/bin/foot "$@"
  pkill -f '^/usr/bin/foot --server'; rm -f "$S"; (setsid -f /usr/bin/foot --server >/tmp/foot.log 2>&1 </dev/null); touch "$T"
  i=0; while [ ! -S "$S" ] && [ $i -lt 60 ]; do sleep 0.05; i=$((i + 1)); done
fi
[ -S "$S" ] || exec /usr/bin/foot "$@"
/usr/bin/footclient -E -a foot "$@"; rc=$?
[ $rc -eq 220 ] && exec /usr/bin/foot "$@"
exit $rc
EOX
# Timers without a systemd user session (there is none here): Omarchy's reminders are `systemd-run --user --on-active=<n>m
# --unit=<name> <command>`, listed and stopped with `systemctl --user`. These two keep such timers as sleeping processes
# under $XDG_RUNTIME_DIR/unomarchy-timers and pass everything else to the real programs.
cat > $B/systemd-run <<'EOX'
#!/bin/bash
# A user timer becomes a sleeping process; any other user run (Omarchy starts the browser and other apps this way) is simply
# started, detached unless it was asked to wait. Anything not for the user session goes to the real program untouched.
all=("$@"); user=0; delay=""; unit=""; wait=0; args=()
while [ $# -gt 0 ]; do case $1 in
  --user) user=1 ;; --wait|--pipe|--pty|-t|-P) wait=1 ;; --on-active=*) delay=${1#*=} ;; --unit=*) unit=${1#*=} ;;
  -p|-u|-E|--property|--unit|--setenv|--description|--slice|--on-active|--on-calendar|--working-directory) [ "$1" = --on-active ] && delay=$2; [ "$1" = --unit ] && unit=$2; shift ;;
  --) shift; args=("$@"); break ;; -*) ;; *) args=("$@"); break ;; esac; shift; done
[ $user = 1 ] && [ ${#args[@]} -gt 0 ] || exec /usr/bin/systemd-run "${all[@]}"
if [ -z "$delay" ]; then [ $wait = 1 ] && exec "${args[@]}"; setsid -f "${args[@]}" >/dev/null 2>&1 </dev/null; exit 0; fi
case $delay in *m) secs=$(( ${delay%m} * 60 )) ;; *h) secs=$(( ${delay%h} * 3600 )) ;; *s) secs=${delay%s} ;; *) secs=$delay ;; esac
D=$XDG_RUNTIME_DIR/unomarchy-timers; mkdir -p "$D"; unit=${unit:-run-$$}; f="$D/$unit.timer"
setsid -f bash -c 'f=$1; shift; secs=$1; shift; echo "$$ $(( $(date +%s) + secs ))" > "$f"; sleep "$secs"; rm -f "$f"; exec "$@"' _ "$f" "$secs" "${args[@]}" >/dev/null 2>&1 </dev/null
for i in 1 2 3 4 5 6 7 8 9 10; do [ -s "$f" ] && break; sleep 0.05; done
EOX
cat > $B/systemctl <<'EOX'
#!/bin/bash
[ "$1" = --user ] || exec /usr/bin/systemctl "$@"
D=$XDG_RUNTIME_DIR/unomarchy-timers; shift; cmd=$1; shift
live() { for f in "$D"/*.timer; do [ -s "$f" ] || continue; read -r pid at < "$f"; kill -0 "$pid" 2>/dev/null || { rm -f "$f"; continue; }; echo "$(basename "$f") $pid $at"; done; }
case $cmd in
  list-timers) json=0; pat="*"; for a in "$@"; do case $a in --output=json) json=1 ;; -*) ;; *) pat=$a ;; esac; done
    if [ $json = 1 ]; then live | while read -r u pid at; do case $u in $pat) printf '{"unit":"%s","next":%s000000}\n' "$u" "$at" ;; esac; done | jq -s .
    else live | while read -r u pid at; do case $u in $pat) echo "$(date -d @$at '+%a %Y-%m-%d %H:%M:%S %Z') - - - $u ${u%.timer}.service" ;; esac; done; fi ;;
  stop) for u in "$@"; do f="$D/${u%.service}"; f="${f%.timer}.timer"; [ -s "$f" ] && { read -r pid at < "$f"; kill -- -"$pid" 2>/dev/null || kill "$pid" 2>/dev/null; rm -f "$f"; }; done ;;
  *) exec /usr/bin/systemctl --user "$cmd" "$@" ;;
esac
EOX
# The host can stop filtering, but kwbox can still be blocked writing to a
# guest pipe. Bound that process too, without signalling the rest of the pipeline.
if [ -x /run/kw/bin/uno-gzip ]; then
  cat > "$B/uno-gzip" <<'EOX'
#!/bin/sh
exec /usr/bin/timeout --foreground -s KILL 60 /run/kw/bin/uno-gzip "$@"
EOX
fi
chmod +x $B/*
export WAYLAND_DISPLAY=wayland-0 XDG_SESSION_TYPE=wayland XDG_CURRENT_DESKTOP=Hyprland XDG_SESSION_DESKTOP=Hyprland HYPRLAND_INSTANCE_SIGNATURE=unomarchy-page
export QT_QPA_PLATFORM=wayland GDK_BACKEND=wayland,x11 MOZ_ENABLE_WAYLAND=1 ELECTRON_OZONE_PLATFORM_HINT=wayland OZONE_PLATFORM=wayland
export DBUS_SESSION_BUS_ADDRESS=unix:path=$XDG_RUNTIME_DIR/bus
# Video decoding: libva would pick Mesa's virtio_gpu driver for this card; unkernel's own (kw, in its layer's Debian path)
# is the one that hands pictures to the browser's decoder.
[ -e /usr/lib/aarch64-linux-gnu/dri/kw_drv_video.so ] && [ -e /dev/dri/renderD128 ] && export LIBVA_DRIVERS_PATH=/usr/lib/aarch64-linux-gnu/dri LIBVA_DRIVER_NAME=kw
[ -S $XDG_RUNTIME_DIR/bus ] || dbus-daemon --session --address=$DBUS_SESSION_BUS_ADDRESS --fork --nopidfile >/tmp/dbus.log 2>&1
env | grep -E '^(LIBVA_DRIVERS_PATH|LIBVA_DRIVER_NAME|OMARCHY_PATH|PATH|XDG_RUNTIME_DIR|WAYLAND_DISPLAY|XDG_SESSION_TYPE|XDG_CURRENT_DESKTOP|XDG_SESSION_DESKTOP|HYPRLAND_INSTANCE_SIGNATURE|DBUS_SESSION_BUS_ADDRESS|QT_QPA_PLATFORM|GDK_BACKEND|MOZ_ENABLE_WAYLAND|ELECTRON_OZONE_PLATFORM_HINT|OZONE_PLATFORM|LANG)=' | sed 's/^/export /' > ~/.desktop-env
# Text size: Omarchy's own knob (its default is 12 px); the page reads the same number for its own parts.
[ "$(cat ~/.local/state/unomarchy/text-size 2>/dev/null)" = "${UNOMARCHY_TEXT:-14}" ] || { omarchy-display-text-size "${UNOMARCHY_TEXT:-14}" >/tmp/text-size.log 2>&1; echo "${UNOMARCHY_TEXT:-14}" > ~/.local/state/unomarchy/text-size; }
# Bluetooth, started by the page when its panel is first opened: the system bus and BlueZ, then wait for the adapter.
cat > ~/.unomarchy-fast-bin/unomarchy-bluetooth-up <<'BT'
#!/bin/bash
[ -x /usr/lib/bluetooth/bluetoothd ] || { echo no-bluez; exit 3; }
[ -S /run/dbus/system_bus_socket ] || { sudo mkdir -p /run/dbus; sudo dbus-uuidgen --ensure; sudo dbus-daemon --system --fork; }
pgrep -x bluetoothd >/dev/null || (sudo setsid -f /usr/lib/bluetooth/bluetoothd -n >/tmp/bluetoothd.log 2>&1 </dev/null)
for i in $(seq 60); do bluetoothctl show 2>/dev/null | grep -q '^Controller' && { bluetoothctl power on >/dev/null 2>&1; echo ok; exit 0; }; sleep 0.25; done
echo no-adapter; exit 4
BT
chmod +x ~/.unomarchy-fast-bin/unomarchy-bluetooth-up
# Notifications sent by programs (notify-send, the browser): a small org.freedesktop.Notifications service that
# hands each one to the page, which draws it. Omarchy's own notifications reach the page through omarchy-shell.
cat > ~/.unomarchy-fast-bin/unomarchy-notifyd <<'NOTE'
#!/usr/bin/python3
import json, os, subprocess, urllib.parse
from gi.repository import Gio, GLib
XML = """<node><interface name="org.freedesktop.Notifications">
<method name="Notify"><arg type="s" direction="in"/><arg type="u" direction="in"/><arg type="s" direction="in"/><arg type="s" direction="in"/><arg type="s" direction="in"/><arg type="as" direction="in"/><arg type="a{sv}" direction="in"/><arg type="i" direction="in"/><arg type="u" direction="out"/></method>
<method name="CloseNotification"><arg type="u" direction="in"/></method>
<method name="GetCapabilities"><arg type="as" direction="out"/></method>
<method name="GetServerInformation"><arg type="s" direction="out"/><arg type="s" direction="out"/><arg type="s" direction="out"/><arg type="s" direction="out"/></method>
<signal name="NotificationClosed"><arg type="u"/><arg type="u"/></signal><signal name="ActionInvoked"><arg type="u"/><arg type="s"/></signal>
</interface></node>"""
last = [0]
def page(obj):
    try: subprocess.run(["notify-page"], input=json.dumps(obj).encode(), timeout=10)
    except Exception: pass
def call(conn, sender, path, iface, method, args, inv):
    if method == "Notify":
        app, replaces, icon, summary, body, actions, hints, timeout = args.unpack()
        if replaces: nid = replaces
        else: last[0] += 1; nid = last[0]
        u = hints.get("urgency", 1)
        obj = {"id": "dbus-%d" % nid, "app": app, "summary": summary, "body": body, "urgency": int(u), "timeout": int(timeout)}
        # What Omarchy's own sender adds (omarchy-notification-send): its glyph, a picture, a command to run on a click, buttons.
        if hints.get("omarchy-glyph"): obj["glyph"] = str(hints["omarchy-glyph"])
        img = hints.get("image-path") or (icon if icon.startswith("/") or icon.startswith("file://") else "")
        if img: obj["image"] = str(img)
        if hints.get("omarchy-sticky"): obj["sticky"] = True
        for key, name in (("omarchy-exec-argv", "exec"), ("omarchy-actions", "actions")):
            try:
                if hints.get(key): obj[name] = json.loads(hints[key])
            except Exception: pass
        page(obj)
        inv.return_value(GLib.Variant("(u)", (nid,)))
    elif method == "CloseNotification":
        page({"close": "dbus-%d" % args.unpack()[0]}); inv.return_value(None)
    elif method == "GetCapabilities": inv.return_value(GLib.Variant("(as)", (["body", "actions", "icon-static"],)))
    elif method == "GetServerInformation": inv.return_value(GLib.Variant("(ssss)", ("unomarchy", "unomarchy", "1", "1.2")))
# The tray: apps with a status icon look for org.kde.StatusNotifierWatcher. This keeps the list and tells the page,
# which draws the icons in the bar; a click there comes back as the item's own Activate.
TRAY_XML = """<node><interface name="org.kde.StatusNotifierWatcher">
<method name="RegisterStatusNotifierItem"><arg type="s" direction="in"/></method><method name="RegisterStatusNotifierHost"><arg type="s" direction="in"/></method>
<property name="RegisteredStatusNotifierItems" type="as" access="read"/><property name="IsStatusNotifierHostRegistered" type="b" access="read"/><property name="ProtocolVersion" type="i" access="read"/>
<signal name="StatusNotifierItemRegistered"><arg type="s"/></signal><signal name="StatusNotifierItemUnregistered"><arg type="s"/></signal><signal name="StatusNotifierHostRegistered"/>
</interface></node>"""
items = {}
def tray_state(conn):
    out = []
    for key in list(items):
        name, path = key.split("/", 1); path = "/" + path
        try: r = conn.call_sync(name, path, "org.freedesktop.DBus.Properties", "GetAll", GLib.Variant("(s)", ("org.kde.StatusNotifierItem",)), None, 0, 2000, None).unpack()[0]
        except Exception: continue
        tip = r.get("ToolTip"); title = r.get("Title") or (tip[2] if tip and len(tip) > 2 else "") or r.get("Id", "")
        out.append({"key": key, "name": name, "path": path, "id": str(r.get("Id", "")), "title": str(title), "icon": str(r.get("IconName", "")), "status": str(r.get("Status", "Active")), "menuOnly": bool(r.get("ItemIsMenu", False)), "menu": str(r.get("Menu", "") or "")})
    page({"tray": out})
def tray_gone(conn, key):
    if key in items: Gio.bus_unwatch_name(items.pop(key)); tray_state(conn)
def tray_call(conn, sender, path, iface, method, args, inv):
    if method == "RegisterStatusNotifierItem":
        svc = args.unpack()[0]; name, opath = (sender, svc) if svc.startswith("/") else (svc, "/StatusNotifierItem"); key = name + opath
        if key not in items:
            items[key] = Gio.bus_watch_name_on_connection(conn, name, Gio.BusNameWatcherFlags.NONE, None, lambda c, n, k=key: tray_gone(c, k))
            conn.emit_signal(None, "/StatusNotifierWatcher", "org.kde.StatusNotifierWatcher", "StatusNotifierItemRegistered", GLib.Variant("(s)", (key,)))
            for sig in ("NewIcon", "NewTitle", "NewStatus", "NewToolTip"): conn.signal_subscribe(name, "org.kde.StatusNotifierItem", sig, opath, None, Gio.DBusSignalFlags.NONE, lambda *a: tray_state(conn))
        inv.return_value(None); tray_state(conn)
    else: inv.return_value(None)
def tray_get(conn, sender, path, iface, prop):
    if prop == "RegisteredStatusNotifierItems": return GLib.Variant("as", list(items))
    if prop == "IsStatusNotifierHostRegistered": return GLib.Variant("b", True)
    return GLib.Variant("i", 0)
def tray_acquired(conn, name): conn.register_object("/StatusNotifierWatcher", Gio.DBusNodeInfo.new_for_xml(TRAY_XML).interfaces[0], tray_call, tray_get, None)
Gio.bus_own_name(Gio.BusType.SESSION, "org.kde.StatusNotifierWatcher", Gio.BusNameOwnerFlags.NONE, tray_acquired, None, None)
# "Open in my own browser": the Chromium extension written at start asks here (this machine only, with the token it was given),
# and the page opens the address in a tab of the visitor's own browser.
OPEN_TOKEN = os.environ.get("UNOMARCHY_OPEN_TOKEN", "")
def open_outside(svc, conn, src):
    try:
        line = conn.get_input_stream().read_bytes(8192, None).get_data().decode("utf-8", "replace").split("\r\n")[0]; u = urllib.parse.urlparse(line.split(" ")[1])
        addr = urllib.parse.parse_qs(u.query).get("u", [""])[0]; ok = bool(OPEN_TOKEN) and u.path == "/open/" + OPEN_TOKEN and addr.startswith(("http://", "https://"))
        conn.get_output_stream().write_all(("HTTP/1.1 %s\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: 0\r\nConnection: close\r\n\r\n" % ("204 No Content" if ok else "403 Forbidden")).encode(), None)
        if ok: page({"open": addr})
    except Exception: pass
    return True
try:
    opener = Gio.SocketService(); opener.add_address(Gio.InetSocketAddress.new_from_string("127.0.0.1", 7391), Gio.SocketType.STREAM, Gio.SocketProtocol.TCP, None); opener.connect("incoming", open_outside); opener.start()
except Exception as e: print("open-outside listener:", e, flush=True)
def acquired(conn, name): conn.register_object("/org/freedesktop/Notifications", Gio.DBusNodeInfo.new_for_xml(XML).interfaces[0], call, None, None)
Gio.bus_own_name(Gio.BusType.SESSION, "org.freedesktop.Notifications", Gio.BusNameOwnerFlags.NONE, acquired, None, None)
GLib.MainLoop().run()
NOTE
chmod +x ~/.unomarchy-fast-bin/unomarchy-notifyd

# A tray item's own menu (com.canonical.dbusmenu, at the path its Menu property names): `unomarchy-tray-menu NAME PATH` prints
# it as JSON for the page to draw, `... click ID` tells the app which row was chosen.
cat > ~/.unomarchy-fast-bin/unomarchy-tray-menu <<'TRAYMENU'
#!/usr/bin/python3
import json, sys, time
from gi.repository import Gio, GLib
name, path = sys.argv[1], sys.argv[2]; conn = Gio.bus_get_sync(Gio.BusType.SESSION); I = "com.canonical.dbusmenu"
if len(sys.argv) > 4 and sys.argv[3] == "click":
    conn.call_sync(name, path, I, "Event", GLib.Variant("(isvu)", (int(sys.argv[4]), "clicked", GLib.Variant("i", 0), int(time.time()) & 0xffffffff)), None, 0, 3000, None); sys.exit(0)
try: conn.call_sync(name, path, I, "AboutToShow", GLib.Variant("(i)", (0,)), None, 0, 2000, None)
except Exception: pass
rev, root = conn.call_sync(name, path, I, "GetLayout", GLib.Variant("(iias)", (0, -1, [])), None, 0, 4000, None).unpack()
def row(n):
    i, p, kids = n; label = str(p.get("label", "")).replace("__", "\0").replace("_", "").replace("\0", "_")
    return {"id": i, "label": label, "sep": p.get("type") == "separator", "on": bool(p.get("enabled", True)), "shown": bool(p.get("visible", True)),
            "toggle": str(p.get("toggle-type", "")), "state": int(p.get("toggle-state", -1)), "rows": [row(k) for k in kids]}
print(json.dumps(row(root)["rows"]))
TRAYMENU
chmod +x ~/.unomarchy-fast-bin/unomarchy-tray-menu

# A tray icon to try the tray with: `unomarchy-tray-test [name] [icon] [seconds]` puts one in the bar and says when it is clicked.
cat > ~/.unomarchy-fast-bin/unomarchy-tray-test <<'TRAY'
#!/usr/bin/python3
import sys
from gi.repository import Gio, GLib
name = sys.argv[1] if len(sys.argv) > 1 else "Tray test"; icon = sys.argv[2] if len(sys.argv) > 2 else "chromium"; secs = int(sys.argv[3]) if len(sys.argv) > 3 else 120
XML = """<node><interface name="org.kde.StatusNotifierItem"><method name="Activate"><arg type="i" direction="in"/><arg type="i" direction="in"/></method><method name="ContextMenu"><arg type="i" direction="in"/><arg type="i" direction="in"/></method>
<property name="Id" type="s" access="read"/><property name="Title" type="s" access="read"/><property name="IconName" type="s" access="read"/><property name="Status" type="s" access="read"/><property name="Menu" type="o" access="read"/></interface></node>"""
MENU = """<node><interface name="com.canonical.dbusmenu"><method name="GetLayout"><arg type="i" direction="in"/><arg type="i" direction="in"/><arg type="as" direction="in"/><arg type="u" direction="out"/><arg type="(ia{sv}av)" direction="out"/></method>
<method name="Event"><arg type="i" direction="in"/><arg type="s" direction="in"/><arg type="v" direction="in"/><arg type="u" direction="in"/></method><method name="AboutToShow"><arg type="i" direction="in"/><arg type="b" direction="out"/></method></interface></node>"""
ROWS = [(1, {"label": GLib.Variant("s", "_Open")}), (2, {"label": GLib.Variant("s", "Mute"), "toggle-type": GLib.Variant("s", "checkmark"), "toggle-state": GLib.Variant("i", 1)}), (3, {"type": GLib.Variant("s", "separator")}), (4, {"label": GLib.Variant("s", "Off today"), "enabled": GLib.Variant("b", False)}), (5, {"label": GLib.Variant("s", "Quit")})]
def menu_call(conn, sender, path, iface, method, args, inv):
    if method == "GetLayout": inv.return_value(GLib.Variant("(u(ia{sv}av))", (1, (0, {}, [GLib.Variant("(ia{sv}av)", (i, p, [])) for i, p in ROWS]))))
    elif method == "AboutToShow": inv.return_value(GLib.Variant("(b)", (False,)))
    else: a = args.unpack(); print(name + ": menu row " + str(a[0]) + " " + a[1], flush=True); inv.return_value(None)
def call(conn, sender, path, iface, method, args, inv): print(name + ": " + ("clicked" if method == "Activate" else "right-clicked"), flush=True); inv.return_value(None)
def get(conn, sender, path, iface, prop): return GLib.Variant("o", "/MenuBar") if prop == "Menu" else GLib.Variant("s", {"Id": name.lower().replace(" ", "-"), "Title": name, "IconName": icon, "Status": "Active"}[prop])
conn = Gio.bus_get_sync(Gio.BusType.SESSION); conn.register_object("/StatusNotifierItem", Gio.DBusNodeInfo.new_for_xml(XML).interfaces[0], call, get, None)
conn.register_object("/MenuBar", Gio.DBusNodeInfo.new_for_xml(MENU).interfaces[0], menu_call, None, None)
conn.call_sync("org.kde.StatusNotifierWatcher", "/StatusNotifierWatcher", "org.kde.StatusNotifierWatcher", "RegisterStatusNotifierItem", GLib.Variant("(s)", ("/StatusNotifierItem",)), None, 0, 5000, None)
print(f"{name}: in the tray for {secs} s (Ctrl+C takes it out)", flush=True); loop = GLib.MainLoop(); GLib.timeout_add_seconds(secs, loop.quit); loop.run()
TRAY
chmod +x ~/.unomarchy-fast-bin/unomarchy-tray-test
# The visitor's own browser, at its own speed: a site that is heavy on an emulated processor can be opened in a tab of the browser this
# page runs in. Three ways in: `unomarchy-open [address]`, the app "My Own Browser" (it can be made the default browser), and in Chromium a
# right click ("Open in my own browser", on a page or a link), the extension's button, or Alt+Shift+O.
OX=~/.local/share/unomarchy/open-outside; OT=$(head -c 12 /dev/urandom | od -An -tx1 | tr -d ' \n'); mkdir -p $OX ~/.local/share/applications
cat > ~/.unomarchy-fast-bin/unomarchy-open <<'EOX'
#!/bin/sh
u=""; for a in "$@"; do case "$a" in http://*|https://*) u="$a"; break ;; esac; done
exec shell-page unomarchy open "$u" >/dev/null
EOX
chmod +x ~/.unomarchy-fast-bin/unomarchy-open
cat > ~/.local/share/applications/unomarchy-own-browser.desktop <<'EOX'
[Desktop Entry]
Type=Application
Name=My Own Browser
Comment=Open pages in the browser this desktop runs in, at its full speed
Exec=unomarchy-open %U
Icon=applications-internet
Categories=Network;WebBrowser;
MimeType=x-scheme-handler/http;x-scheme-handler/https;text/html;
EOX
cat > $OX/manifest.json <<'EOX'
{ "manifest_version": 3, "name": "Open in my own browser", "version": "1.0", "description": "unomarchy: opens this page, or a link, in the browser this desktop runs in.",
  "permissions": ["activeTab", "contextMenus"], "host_permissions": ["http://127.0.0.1:7391/*"], "background": { "service_worker": "background.js" },
  "action": { "default_title": "Open in my own browser" }, "commands": { "_execute_action": { "suggested_key": { "default": "Alt+Shift+O" } } } }
EOX
cat > $OX/background.js <<EOX
const send = (u) => { if (/^https?:/.test(u || "")) fetch("http://127.0.0.1:7391/open/$OT?u=" + encodeURIComponent(u)).catch(() => {}); };
chrome.action.onClicked.addListener((tab) => send(tab.url));
chrome.runtime.onInstalled.addListener(() => chrome.contextMenus.create({ id: "out", title: "Open in my own browser", contexts: ["page", "link"] }));
chrome.contextMenus.onClicked.addListener((info, tab) => send(info.linkUrl || info.pageUrl || (tab && tab.url)));
EOX
CF=~/.config/chromium-flags.conf; touch $CF; sed -i "s#,$OX##g; \\#^--load-extension=$OX\$#d" $CF
if grep -q '^--load-extension=' $CF; then sed -i "s#^\(--load-extension=.*\)\$#\1,$OX#" $CF; else echo "--load-extension=$OX" >> $CF; fi
(UNOMARCHY_OPEN_TOKEN=$OT setsid -f ~/.unomarchy-fast-bin/unomarchy-notifyd >/tmp/notifyd.log 2>&1 </dev/null)
(~/.unomarchy-fast-bin/unomarchy-sound-up >/dev/null 2>&1 &)
# pacman keeps every package file it downloads. On a disk of 4 GB that is kept between visits, that is space lost for
# good (666 MB after one game): the downloads are deleted after each install, and whatever is left from before, now.
sudo -n mkdir -p /etc/pacman.d/hooks 2>/dev/null && sudo -n tee /etc/pacman.d/hooks/zz-unomarchy-free-cache.hook >/dev/null 2>&1 <<'EOX'
[Trigger]
Operation = Install
Operation = Upgrade
Type = Package
Target = *

[Action]
Description = Freeing the download cache...
When = PostTransaction
Exec = /usr/bin/find /var/cache/pacman/pkg -mindepth 1 -delete
EOX
sudo -n find /var/cache/pacman/pkg -mindepth 1 -delete 2>/dev/null || true
# Chromium asks a keyring for its passwords and shows a prompt when there is none: it keeps them itself here.
# Omarchy's flags name gnome-libsecret, so the line is rewritten, not only added. While the prompt waits, no page loads.
mkdir -p ~/.config; touch ~/.config/chromium-flags.conf; sed -i '/^--password-store=/d' ~/.config/chromium-flags.conf; echo "--password-store=basic" >> ~/.config/chromium-flags.conf
# Opt-in for a disposable session. Respect explicit user preferences.
if [ "${UNOMARCHY_INSTANT_SCROLL:-0}" = 1 ]; then
  # Match the guest launcher's parsing of quoted and space-separated flags.
  if ! grep -vE '^[[:space:]]*(#|$)' ~/.config/chromium-flags.conf | tr -d '\r' |
      xargs printf '%s\n' | grep -Eq '^--(enable|disable)-smooth-scrolling(=|$)'; then
    echo --disable-smooth-scrolling >> ~/.config/chromium-flags.conf
  fi
fi
# A phone-page extension for heavy sites was tried behind ?light=1 and taken out (docs/measurements.md). A stored
# machine that was started with it still has it in Chromium's flags: taken out here.
LX=~/.local/share/unomarchy/light-sites; sed -i "s#,$LX##g; \\#^--load-extension=$LX\$#d" ~/.config/chromium-flags.conf; rm -rf ~/.local/share/unomarchy/light-sites
# Omarchy's default editor is its own "plain" app, then nvim; neither is in this image, so every "edit this config" row
# died. Where the user has chosen nothing and neither is here, the first editor that is here becomes the default.
E=~/.local/state/omarchy/defaults/editor
if [ ! -f $E ] && ! command -v plain >/dev/null && ! command -v nvim >/dev/null; then for e in vim nano vi; do command -v $e >/dev/null && { mkdir -p ${E%/*}; echo $e > $E; break; }; done; fi
# Programs Omarchy's Capture and Toggle rows call that are not here; the page does their work (fast.mjs, window.unomarchy):
# omasnap takes the screenshot, hyprpicker picks a colour, the screen recorder is the browser's, hyprsunset is the page's warm filter.
printf '#!/bin/sh\nexec shell-page unomarchy shot "$@" >/dev/null\n' > $B/omasnap
printf '#!/bin/sh\ncase " $* " in *" -z "*|*" -r "*) exec sleep 600 ;; esac\nexec shell-page unomarchy pick >/dev/null\n' > $B/hyprpicker
printf '#!/bin/bash\nwhile :; do sleep 3600; done\n' > $B/hyprsunset
# Omarchy's screensaver is a layer-shell program and this display has no layer shell: the page draws one (fast-lock.mjs).
# The home folder comes back from the last visit, which ended without a shutdown: Chromium's lock on its profile names a
# process of that visit, and it would offer to restore a crashed session.
rm -f ~/.config/chromium/Singleton* 2>/dev/null
[ ! -f ~/.config/chromium/Default/Preferences ] || sed -i 's/"exit_type":"Crashed"/"exit_type":"Normal"/; s/"exited_cleanly":false/"exited_cleanly":true/' ~/.config/chromium/Default/Preferences 2>/dev/null
[ ! -f "$HOME/.config/chromium/Local State" ] || sed -i 's/"exited_cleanly":false/"exited_cleanly":true/' "$HOME/.config/chromium/Local State" 2>/dev/null
# The stored disk, deleted on request: the page asks first, then reloads.
printf '#!/bin/sh\nexec shell-page unomarchy reset >/dev/null\n' > $B/unomarchy-reset; chmod +x $B/unomarchy-reset
printf '#!/bin/sh\nexec shell-page unomarchy screensaver "$@" >/dev/null\n' > $B/omarchy-launch-screensaver; chmod +x $B/omarchy-launch-screensaver
cat > $B/omarchy-capture-screenrecording <<'EOF'
#!/bin/bash
case " $* " in
*" --status "*) [ "$(shell-page unomarchy record status)" = recording ] ;;
*" --stop-recording "*) shell-page unomarchy record stop >/dev/null ;;
*) shell-page unomarchy record toggle >/dev/null ;;
esac
EOF
# The clock's zone: the browser's, or the one chosen in Setup > Region > Timezone. timedatectl needs systemd, so the three
# things Omarchy asks of it are answered here; the rest goes to the real one.
[ -n "${UNOMARCHY_TZ:-}" ] && [ -e "/usr/share/zoneinfo/$UNOMARCHY_TZ" ] && sudo ln -sf "/usr/share/zoneinfo/$UNOMARCHY_TZ" /etc/localtime
cat > $B/timedatectl <<'EOF'
#!/bin/bash
zone() { z=$(readlink /etc/localtime); echo "${z#/usr/share/zoneinfo/}"; }
case "${1:-status}" in
list-timezones) { echo UTC; awk '!/^#/ { print $3 }' /usr/share/zoneinfo/zone1970.tab; } | sort -u ;;
set-timezone) [ -n "${2:-}" ] && [ -e "/usr/share/zoneinfo/$2" ] || { echo "Failed to set time zone: Invalid or not installed time zone '${2:-}'" >&2; exit 1; }
  if [ "$(id -u)" = 0 ]; then ln -sf "/usr/share/zoneinfo/$2" /etc/localtime; else sudo ln -sf "/usr/share/zoneinfo/$2" /etc/localtime; fi ;;
show) case " $* " in *Timezone*) case " $* " in *" --value "*) zone ;; *) echo "Timezone=$(zone)" ;; esac ;; *) exec /usr/bin/timedatectl "$@" ;; esac ;;
status) echo "               Local time: $(date '+%a %Y-%m-%d %H:%M:%S %Z')"; echo "                Time zone: $(zone) ($(date '+%Z, %z'))" ;;
*) exec /usr/bin/timedatectl "$@" ;;
esac
EOF
chmod +x $B/omasnap $B/hyprpicker $B/hyprsunset $B/omarchy-capture-screenrecording $B/timedatectl
# sudo keeps its own PATH: where it would not find the stand-in, `sudo timedatectl` is pointed at it.
sudo sh -c "[ -e /etc/sudoers.d/unomarchy-path ] || echo 'Defaults secure_path=\"$B:/usr/local/sbin:/usr/local/bin:/usr/bin\"' > /etc/sudoers.d/unomarchy-path" 2>/dev/null
# Programs that are not in this image come as add-ons, fetched through the page on first use and unpacked over / (tools/make-addon.sh):
# ffmpeg (53 packages, 30 MB) for Transcode; tesseract and zbarimg (17 MB) for Capture > Text and QR Code. After that the
# stand-in only hands over. One add-on is fetched once per session.
for pair in ffmpeg:ffmpeg ffprobe:ffmpeg tesseract:capture zbarimg:capture; do f=${pair%%:*}; [ -x /usr/bin/$f ] || { sed "s/@ADDON@/${pair##*:}/g" > $B/$f <<'EOF'
#!/bin/bash
me=${0##*/}
if [ ! -x /usr/bin/$me ]; then
  notify-send -t 60000 "Getting $me" 'A download of a few seconds, once per session.' 2>/dev/null
  ( flock 9; [ -x /usr/bin/$me ] || addon-page @ADDON@ ) 9>/tmp/.unomarchy-addon-@ADDON@.lock
  [ -x /usr/bin/$me ] || { echo "$me: could not be fetched" >&2; notify-send "$me could not be fetched" 2>/dev/null; exit 127; }
fi
exec /usr/bin/$me "$@"
EOF
chmod +x $B/$f; }; done
# mise (38 MB) is fetched only when Install > Development is used: a stand-in named mise would be found by every new
# shell (Omarchy's bashrc activates mise where it exists) and each terminal would wait for the download.
cat > $B/omarchy-install-dev-env <<'EOF'
#!/bin/bash
if [ ! -x /usr/bin/mise ]; then
  echo "Getting mise (38 MB, once per session)..."
  ( flock 9; [ -x /usr/bin/mise ] || addon-page mise ) 9>/tmp/.unomarchy-addon-mise.lock
  [ -x /usr/bin/mise ] || { echo "mise could not be fetched" >&2; exit 127; }
fi
exec /usr/share/omarchy/bin/omarchy-install-dev-env "$@"
EOF
chmod +x $B/omarchy-install-dev-env
# Capture > Text and QR Code freeze the screen (hyprpicker -r -z), ask for a region (slurp) and read it (grim -g): the page
# answers the last two, and the freeze is a wait.
printf '#!/bin/sh\nexec capture-page region\n' > $B/slurp
cat > $B/grim <<'EOF'
#!/bin/bash
g=""; out=""; while [ $# -gt 0 ]; do case "$1" in -g) g=$2; shift ;; -*) ;; *) out=$1 ;; esac; shift; done
t=/tmp/unomarchy-grab-$$.png; capture-page grab "$g" $t || exit 1
if [ -z "$out" ] || [ "$out" = - ]; then cat $t; rm -f $t; else mv $t "$out"; fi
EOF
chmod +x $B/slurp $B/grim
# Omarchy's file chooser is the desktop portal's, which is not here: the same question is asked through Omarchy's own list,
# over the files (or folders) in the home folder.
cat > $B/omarchy-file-select <<'EOF'
#!/bin/bash
title="Select file"; dir=0; exts=""
while [ $# -gt 0 ]; do case "$1" in --title) title=$2; shift ;; --directory) dir=1 ;; --extensions) exts=$2; shift ;; --multiple) ;; *) echo "omarchy-file-select: unknown option $1" >&2; exit 2 ;; esac; shift; done
cd ~ || exit 2
if [ $dir = 1 ]; then list=$(find . -mindepth 1 -maxdepth 3 -type d -not -path '*/.*' | sort)
else rx='.*'; [ -n "$exts" ] && rx=".*\.\(${exts// /\\|}\)"; list=$(find . -maxdepth 4 -type f -not -path '*/.*' -iregex "$rx" | sort); fi
[ -n "$list" ] || { notify-send "Nothing to choose from" "No matching files in your home folder." 2>/dev/null; exit 1; }
pick=$(printf '%s\n' "$list" | sed 's|^\./||' | omarchy-menu-select "$title" -- --width 520 --maxheight 520) || exit 1
[ -n "$pick" ] && echo "$HOME/$pick"
EOF
chmod +x $B/omarchy-file-select
# The home folders programs expect (Transcode and the screen recorder read ~/Pictures and ~/Videos).
if command -v xdg-user-dirs-update >/dev/null; then xdg-user-dirs-update 2>/dev/null; else mkdir -p ~/Desktop ~/Documents ~/Downloads ~/Music ~/Pictures ~/Videos; fi; mkdir -p ~/Pictures ~/Videos
# The Wayland relay (unkernel's wland): it links the apps' windows to the page.
/usr/lib/kw/bin/wland true >/tmp/wland.log 2>&1
(nohup /usr/bin/foot --server >/tmp/foot.log 2>&1 &); touch $XDG_RUNTIME_DIR/foot-server.stamp
echo unomarchy-fast-started
