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
# Omarchy starts every program through `uwsm-app -- command`, which asks a systemd user session to run
# it. There is no such session in this machine (its first process is unkernel's), so a stand-in runs
# the program directly; it comes before the real one on the PATH. xdg-terminal-exec gets one only
# where the base has none.
printf '#!/bin/sh\n# uwsm-app [-p PROP]... [--] command: options are for systemd, the command is run.\nwhile [ $# -gt 0 ]; do case "$1" in --) shift; break ;; -p|-u|-s|-t|-a) shift 2 ;; -*) shift ;; *) break ;; esac; done\nexec "$@"\n' > ~/.unomarchy-bin/uwsm-app
command -v xdg-terminal-exec >/dev/null || cat > ~/.unomarchy-bin/xdg-terminal-exec <<'EOX'
#!/bin/sh
# xdg-terminal-exec [--app-id=ID] [--title=T] [--dir=D] [--] [command...]
set --  "$@"; args=""
while [ $# -gt 0 ]; do case "$1" in
  --app-id=*) args="$args --app-id=${1#--app-id=}" ;; --title=*) args="$args --title=${1#--title=}" ;; --dir=*) args="$args --working-directory=${1#--dir=}" ;;
  --print-id) echo foot.desktop; exit 0 ;;   # Omarchy asks which terminal is the default
  -e|--) shift; break ;; -*) ;; *) break ;; esac; shift; done
[ $# -gt 0 ] && exec foot $args -e "$@"; exec foot $args
EOX
# `browser [url]`: Chromium as a window, for bases whose image did not bring the wrapper.
command -v browser >/dev/null || printf '#!/bin/sh\n[ -f "$HOME/.desktop-env" ] && . "$HOME/.desktop-env"\nexec setsid -f chromium --ozone-platform=wayland --no-first-run --no-default-browser-check --password-store=basic "$@" >/tmp/chromium.log 2>&1\n' > ~/.unomarchy-bin/browser
chmod +x ~/.unomarchy-bin/* 2>/dev/null
mkdir -p ~/.config ~/.cache/hyprland ~/.local/state/omarchy/current ~/work
[ -d ~/.config/hypr ] || cp -rn $OMARCHY_PATH/config/* ~/.config/ 2>/dev/null   # Omarchy's package puts it in /etc/skel; a plain copy does not
# The canvas is 1280x720: one pixel per pixel, whatever Omarchy's auto scale would pick.
# foot is the terminal in this image; Omarchy reads the choice from this list.
[ -e ~/.config/xdg-terminals.list ] || echo foot.desktop > ~/.config/xdg-terminals.list
# Key repeat comes from the visitor's computer (app.mjs), not from the machine: when the machine is
# busy it sees a release late and repeats a key that was only tapped. Rate 0 is "no repeat" in the Wayland protocol.
printf '\nhl.config({ input = { repeat_rate = 0, repeat_delay = 2000 } })\n' >> ~/.config/hypr/input.lua
printf 'omarchy_monitor_panel_settings = false\nhl.monitor({ output = "", mode = "preferred", position = "auto", scale = 1 })\nhl.env("GDK_SCALE", "1")\n' >> ~/.config/hypr/monitors.lua
# No first-run welcome (Wi-Fi, keybindings, theme tips): this is not an installed laptop.
mkdir -p ~/.local/state/omarchy/done && touch ~/.local/state/omarchy/done/first-run-user
(omarchy-theme-set "${1:-Tokyo Night}" >/tmp/theme.log 2>&1; echo theme-exit=$? >>/tmp/theme.log)
mkdir -p ~/.local/state/unomarchy && touch ~/.local/state/unomarchy/home-ready
fi
[ -n "${UNOMARCHY_PREPARE:-}" ] && exit 0
# ---- Part 2: every start.
# Omarchy 4.6 can use qs ipc directly, but tries the socket even on
# images without socat. Gate that path in a per-boot copy of its client.
# Leave the installed package and any persistent home untouched.
if ! command -v socat >/dev/null && [ -f /usr/bin/omarchy-shell ]; then
  client_dir="$XDG_RUNTIME_DIR/unomarchy-bin"
  mkdir -p "$client_dir" &&
    sed 's|^if \[\[ -S \$socket |if command -v socat >/dev/null \&\& [[ -S $socket |' /usr/bin/omarchy-shell > "$client_dir/omarchy-shell" &&
    chmod 755 "$client_dir/omarchy-shell" &&
    export PATH="$client_dir:$PATH"
fi
# The packaged home already has a theme. Apply the requested one before
# Hyprland, Quickshell and the Foot server first read their configurations.
if [ -n "${1:-}" ] && [ "$(cat ~/.local/state/omarchy/current/theme.name)" != "$1" ]; then
  OMARCHY_THEME_HEADLESS=1 omarchy-theme-set "$1" >/tmp/theme.log 2>&1 || exit 1
  [ "$(cat ~/.local/state/omarchy/current/theme.name)" = "$1" ] || exit 1
fi
# Omarchy starts some programs (the browser among them) with `systemd-run --user ... command`. There is
# no systemd session here, so a stand-in runs the command directly, detached.
cat > ~/.unomarchy-bin/systemd-run <<'EOX'
#!/bin/sh
while [ $# -gt 0 ]; do case "$1" in --) shift; break ;; -p|-u|-E|-M|-H|-G|-S|-d|-t) shift 2 ;; -*) shift ;; *) break ;; esac; done
[ $# -gt 0 ] || exit 0
exec setsid -f "$@" >/dev/null 2>&1
EOX
chmod +x ~/.unomarchy-bin/systemd-run
# libinput only takes devices udev has described; nothing else starts udev here.
sudo /usr/lib/systemd/systemd-udevd --daemon >/tmp/udev.log 2>&1; sudo udevadm trigger --action=add; sudo udevadm settle --timeout=20
# udev's rules move the render node to group "render" (mode 660); the user here is not in it.
sudo chmod 666 /dev/dri/renderD128
# The page says how dense the visitor's screen is: 2 on a high-density one, where the monitor has twice
# the pixels each way and the desktop is scaled to keep its size.
sed -i "s/position = \"auto\", scale = [0-9.]* })/position = \"auto\", scale = ${UNOMARCHY_SCALE:-1} })/" ~/.config/hypr/monitors.lua
# Text size: Omarchy's own knob for its shell, GTK programs and the terminal (its default is 12 px).
omarchy-display-text-size "${UNOMARCHY_TEXT:-14}" >/tmp/text-size.log 2>&1 || true
# The pointer the visitor sees is their own computer's, which moves at once; the machine's would trail
# behind it, so it is not drawn.
grep -q 'invisible = true' ~/.config/hypr/input.lua || printf '\nhl.config({ cursor = { invisible = true } })\n' >> ~/.config/hypr/input.lua
# Hyprland's own launcher where the base has it (it watches over the compositor); started bare,
# Hyprland puts a red warning on the screen.
# Animations, blur and shadows: each one is many frames for an emulated processor to draw (a terminal
# opens in 0.9 s without them, 2.4 s with). Off unless the visitor turns Omarchy's own look back on.
sed -i '/unomarchy-fx/d' ~/.config/hypr/input.lua
[ "${UNOMARCHY_FX:-0}" = 1 ] || echo 'hl.config({ animations = { enabled = false }, decoration = { blur = { enabled = false }, shadow = { enabled = false } } }) -- unomarchy-fx' >> ~/.config/hypr/input.lua
HYPR=Hyprland; command -v start-hyprland >/dev/null && HYPR=start-hyprland
(nohup $HYPR >/tmp/hypr.log 2>&1 &)
# Omarchy starts the rest through systemd units; there is no systemd session here.
for i in $(seq 60); do [ -S $XDG_RUNTIME_DIR/wayland-1 ] && break; sleep 0.5; done
export WAYLAND_DISPLAY=wayland-1 HYPRLAND_INSTANCE_SIGNATURE=$(ls -t $XDG_RUNTIME_DIR/hypr | head -1) QT_QPA_PLATFORM=wayland
export DBUS_SESSION_BUS_ADDRESS=unix:path=$XDG_RUNTIME_DIR/bus; (dbus-daemon --session --address=$DBUS_SESSION_BUS_ADDRESS --fork >/tmp/dbus.log 2>&1)
env | grep -E '^(OMARCHY_PATH|PATH|XDG_RUNTIME_DIR|WAYLAND_DISPLAY|HYPRLAND_INSTANCE_SIGNATURE|DBUS_SESSION_BUS_ADDRESS|QT_QPA_PLATFORM|LANG)=' | sed 's/^/export /' > ~/.desktop-env
(nohup quickshell -n -p $OMARCHY_PATH/shell >/tmp/qs.log 2>&1 &)
# One terminal server. A new terminal is then a window of a program that is already running, with its
# fonts loaded (0.1 to 0.2 s here), instead of a new program (0.6 to 1 s). `foot` goes to the server
# unless an option asks for something only a new foot can do, or the server is gone.
cat > ~/.unomarchy-bin/foot <<'EOX'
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
[ $rc -eq 220 ] && exec /usr/bin/foot "$@"   # 220: footclient could not reach the server
exit $rc
EOX
chmod +x ~/.unomarchy-bin/foot
# Omarchy's bar asks ImageMagick to sample the wallpaper behind it (omarchy-bar-text-color) at start
# and whenever its widgets move, for instance when a window opens. Decoding the 5120x2880 wallpaper
# takes 4 s of this processor each time, for the same answer. `magick` remembers what it wrote to
# standard output for the same arguments and the same input file; anything else goes straight through.
cat > ~/.unomarchy-bin/magick <<'EOX'
#!/usr/bin/bash
last=${!#}; in=""
for a in "$@"; do f=${a%\[*\]}; [[ $a != -* && -f $f ]] && { in=$f; break; }; done
[[ $# -gt 1 && $last == *:- && -n $in ]] || exec /usr/bin/magick "$@"
dir=${XDG_CACHE_HOME:-$HOME/.cache}/unomarchy-magick; mkdir -p "$dir"
key=$( { printf '%s\0' "$@"; stat -Lc '%s %Y' -- "$in"; } | md5sum ); out=$dir/${key%% *}
if [[ ! -s $out ]]; then
  # In its own session and without the caller's five-second limit: if the caller gives up, the
  # answer is still there for the next time it asks.
  MAGICK_TIME_LIMIT=120 setsid -w bash -c '/usr/bin/magick "$@" > "$0.$$" 2>/dev/null && mv -f "$0.$$" "$0" || rm -f "$0.$$"' "$out" "$@" </dev/null
fi
[[ -s $out ]] && exec cat "$out"
exit 1
EOX
chmod +x ~/.unomarchy-bin/magick
[ "${UNOMARCHY_FOOTSERVER:-1}" = 1 ] && { (nohup /usr/bin/foot --server >/tmp/foot.log 2>&1 &); touch $XDG_RUNTIME_DIR/foot-server.stamp; }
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
