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
chmod +x $B/*
export WAYLAND_DISPLAY=wayland-0 XDG_SESSION_TYPE=wayland XDG_CURRENT_DESKTOP=Hyprland XDG_SESSION_DESKTOP=Hyprland HYPRLAND_INSTANCE_SIGNATURE=unomarchy-page
export QT_QPA_PLATFORM=wayland GDK_BACKEND=wayland,x11 MOZ_ENABLE_WAYLAND=1 ELECTRON_OZONE_PLATFORM_HINT=wayland OZONE_PLATFORM=wayland
export DBUS_SESSION_BUS_ADDRESS=unix:path=$XDG_RUNTIME_DIR/bus
[ -S $XDG_RUNTIME_DIR/bus ] || dbus-daemon --session --address=$DBUS_SESSION_BUS_ADDRESS --fork --nopidfile >/tmp/dbus.log 2>&1
env | grep -E '^(OMARCHY_PATH|PATH|XDG_RUNTIME_DIR|WAYLAND_DISPLAY|XDG_SESSION_TYPE|XDG_CURRENT_DESKTOP|XDG_SESSION_DESKTOP|HYPRLAND_INSTANCE_SIGNATURE|DBUS_SESSION_BUS_ADDRESS|QT_QPA_PLATFORM|GDK_BACKEND|MOZ_ENABLE_WAYLAND|ELECTRON_OZONE_PLATFORM_HINT|OZONE_PLATFORM|LANG)=' | sed 's/^/export /' > ~/.desktop-env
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
import json, subprocess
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
        out.append({"key": key, "name": name, "path": path, "id": str(r.get("Id", "")), "title": str(title), "icon": str(r.get("IconName", "")), "status": str(r.get("Status", "Active")), "menuOnly": bool(r.get("ItemIsMenu", False))})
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
def acquired(conn, name): conn.register_object("/org/freedesktop/Notifications", Gio.DBusNodeInfo.new_for_xml(XML).interfaces[0], call, None, None)
Gio.bus_own_name(Gio.BusType.SESSION, "org.freedesktop.Notifications", Gio.BusNameOwnerFlags.NONE, acquired, None, None)
GLib.MainLoop().run()
NOTE
chmod +x ~/.unomarchy-fast-bin/unomarchy-notifyd
(setsid -f ~/.unomarchy-fast-bin/unomarchy-notifyd >/tmp/notifyd.log 2>&1 </dev/null)
# Chromium asks a keyring for its passwords and shows a prompt when there is none: it keeps them itself here.
grep -qs password-store ~/.config/chromium-flags.conf || { mkdir -p ~/.config; echo "--password-store=basic" >> ~/.config/chromium-flags.conf; }
# The Wayland relay (unkernel's wland): it links the apps' windows to the page.
/usr/lib/kw/bin/wland true >/tmp/wland.log 2>&1
(nohup /usr/bin/foot --server >/tmp/foot.log 2>&1 &); touch $XDG_RUNTIME_DIR/foot-server.stamp
echo unomarchy-fast-started
