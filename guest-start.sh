# Runs inside the machine, as the user, once per boot. Lays Omarchy's configuration into a fresh home,
# starts Hyprland with it and then Omarchy's shell. Nothing about AI models is set here: agents are
# configured by the visitor inside the desktop, as on an installed Omarchy.
# Omarchy's agents panel refreshes AI-usage figures with a dozen Python collectors: about a minute of
# work on the emulated CPUs after start. No such accounts exist here, so it is a no-op (?usage=orig keeps it).
export OMARCHY_PATH=/usr/share/omarchy PATH=$HOME/.unomarchy-bin:/usr/share/omarchy/bin:$PATH XDG_RUNTIME_DIR=/run/user/1000 LIBSEAT_BACKEND=noop LANG=C.UTF-8
# Omarchy's scripts keep their locks in the runtime directory, so it comes first.
sudo mkdir -p $XDG_RUNTIME_DIR; sudo chown user $XDG_RUNTIME_DIR; chmod 700 $XDG_RUNTIME_DIR
# ---- Part 1: the home. Done once: build-image.sh runs it into the image (UNOMARCHY_PREPARE=1), since
# Omarchy's theme setup alone takes about 17 s in the machine. A home that lacks it gets it here.
if [ ! -e ~/.local/state/unomarchy/home-ready ]; then
mkdir -p ~/.unomarchy-bin
case "${UNOMARCHY_USAGE:-noop}" in
noop) printf '#!/bin/sh\nexit 0\n' > ~/.unomarchy-bin/omarchy-agent-usage-update ;;
once) cat > ~/.unomarchy-bin/omarchy-agent-usage-update <<'EOU'
#!/bin/sh
m="$HOME/.cache/agent-usage-ran"; [ -e "$m" ] && exit 0; mkdir -p "$HOME/.cache"; : > "$m"
exec /usr/share/omarchy/bin/omarchy-agent-usage-update "$@"
EOU
;;
esac
# Omarchy starts programs through uwsm (a systemd session manager) and xdg-terminal-exec. Where the
# base has neither, these two stand in: run the program, and open the terminal. A base that has them keeps its own.
command -v uwsm-app >/dev/null || printf '#!/bin/sh\n# uwsm-app [-p PROP]... [--] command: options are for systemd, the command is run.\nwhile [ $# -gt 0 ]; do case "$1" in --) shift; break ;; -p|-u|-s|-t|-a) shift 2 ;; -*) shift ;; *) break ;; esac; done\nexec "$@"\n' > ~/.unomarchy-bin/uwsm-app
command -v xdg-terminal-exec >/dev/null || cat > ~/.unomarchy-bin/xdg-terminal-exec <<'EOX'
#!/bin/sh
# xdg-terminal-exec [--app-id=ID] [--title=T] [--dir=D] [--] [command...]
set --  "$@"; args=""
while [ $# -gt 0 ]; do case "$1" in
  --app-id=*) args="$args --app-id=${1#--app-id=}" ;; --title=*) args="$args --title=${1#--title=}" ;; --dir=*) args="$args --working-directory=${1#--dir=}" ;;
  -e|--) shift; break ;; -*) ;; *) break ;; esac; shift; done
[ $# -gt 0 ] && exec foot $args -e "$@"; exec foot $args
EOX
chmod +x ~/.unomarchy-bin/* 2>/dev/null
mkdir -p ~/.config ~/.cache/hyprland ~/.local/state/omarchy/current ~/work
cp -rn $OMARCHY_PATH/config/* ~/.config/ 2>/dev/null
# The canvas is 1280x720: one pixel per pixel, whatever Omarchy's auto scale would pick.
printf 'omarchy_monitor_panel_settings = false\nhl.monitor({ output = "", mode = "preferred", position = "auto", scale = 1 })\nhl.env("GDK_SCALE", "1")\n' >> ~/.config/hypr/monitors.lua
# No first-run welcome (Wi-Fi, keybindings, theme tips): this is not an installed laptop.
mkdir -p ~/.local/state/omarchy/done && touch ~/.local/state/omarchy/done/first-run-user
(omarchy-theme-set "${1:-Tokyo Night}" >/tmp/theme.log 2>&1; echo theme-exit=$? >>/tmp/theme.log)
mkdir -p ~/.local/state/unomarchy && touch ~/.local/state/unomarchy/home-ready
fi
[ -n "${UNOMARCHY_PREPARE:-}" ] && exit 0
# ---- Part 2: every start.
# libinput only takes devices udev has described; nothing else starts udev here.
sudo /usr/lib/systemd/systemd-udevd --daemon >/tmp/udev.log 2>&1; sudo udevadm trigger --action=add; sudo udevadm settle --timeout=20
# udev's rules move the render node to group "render" (mode 660); the user here is not in it.
sudo chmod 666 /dev/dri/renderD128
(nohup Hyprland >/tmp/hypr.log 2>&1 &)
# Omarchy starts the rest through systemd units; there is no systemd session here.
for i in $(seq 60); do [ -S $XDG_RUNTIME_DIR/wayland-1 ] && break; sleep 0.5; done
export WAYLAND_DISPLAY=wayland-1 HYPRLAND_INSTANCE_SIGNATURE=$(ls -t $XDG_RUNTIME_DIR/hypr | head -1) QT_QPA_PLATFORM=wayland
export DBUS_SESSION_BUS_ADDRESS=unix:path=$XDG_RUNTIME_DIR/bus; (dbus-daemon --session --address=$DBUS_SESSION_BUS_ADDRESS --fork >/tmp/dbus.log 2>&1)
env | grep -E '^(OMARCHY_PATH|PATH|XDG_RUNTIME_DIR|WAYLAND_DISPLAY|HYPRLAND_INSTANCE_SIGNATURE|DBUS_SESSION_BUS_ADDRESS|QT_QPA_PLATFORM|LANG)=' | sed 's/^/export /' > ~/.desktop-env
(nohup quickshell -n -p $OMARCHY_PATH/shell >/tmp/qs.log 2>&1 &)
# Copy in the desktop reaches the visitor's clipboard: each new selection is handed to the page.
(nohup wl-paste --type text --watch clip-page >/tmp/clip.log 2>&1 &)
# yoyo reads this when started in ~/work: where it is and what it can drive.
[ -e ~/work/YOYO.md ] || cat > ~/work/YOYO.md <<'EOM'
# Where you are

A terminal on Omarchy (Hyprland with Omarchy's shell), in a Linux machine running inside a browser tab.
The person talking to you sees the whole desktop. It is about 20 times slower than a real computer.

- Open a program as a window: `setsid -f foot -e bash -c '<command>' >/dev/null 2>&1`.
- Windows as JSON: `hyprctl -j clients`. Act on them: `hyprctl dispatch '<lua>'`, e.g.
  `hl.dsp.focus({ window = "class:foot" })`, `hl.dsp.window.close()`.
- Screenshot: `grim /tmp/shot.png`. Omarchy's commands: `omarchy commands`.
- A web page as a window: `browser <url>` (slow to start).
EOM
echo unomarchy-started
