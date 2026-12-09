# Spike: run inside the guest. Sets up Omarchy's config for the user, starts Hyprland with it, then
# Omarchy's shell and a terminal with yoyo in it.
# Omarchy's agents panel refreshes AI-usage figures with a dozen Python collectors: about a minute of
# work on the emulated CPUs after start. No such accounts exist here, so it is a no-op (?usage=orig keeps it).
mkdir -p ~/.spike-bin
case "${YOYO_USAGE:-noop}" in
noop) printf '#!/bin/sh\nexit 0\n' > ~/.spike-bin/omarchy-agent-usage-update ;;
once) cat > ~/.spike-bin/omarchy-agent-usage-update <<'EOU'
#!/bin/sh
m="$HOME/.cache/agent-usage-ran"; [ -e "$m" ] && exit 0; mkdir -p "$HOME/.cache"; : > "$m"
exec /usr/share/omarchy/bin/omarchy-agent-usage-update "$@"
EOU
;;
esac
chmod +x ~/.spike-bin/* 2>/dev/null
export OMARCHY_PATH=/usr/share/omarchy PATH=$HOME/.spike-bin:/usr/share/omarchy/bin:$PATH XDG_RUNTIME_DIR=/run/user/1000 LIBSEAT_BACKEND=noop LANG=C.UTF-8
sudo mkdir -p $XDG_RUNTIME_DIR; sudo chown user $XDG_RUNTIME_DIR; chmod 700 $XDG_RUNTIME_DIR
mkdir -p ~/.config ~/.cache/hyprland ~/.local/state/omarchy/current ~/work
cp -rn $OMARCHY_PATH/config/* ~/.config/ 2>/dev/null
# The canvas is 1280x720: one pixel per pixel, whatever Omarchy's auto scale would pick.
printf 'omarchy_monitor_panel_settings = false\nhl.monitor({ output = "", mode = "preferred", position = "auto", scale = 1 })\nhl.env("GDK_SCALE", "1")\n' >> ~/.config/hypr/monitors.lua
# No first-run welcome (Wi-Fi, keybindings, theme tips): this is not an installed laptop.
mkdir -p ~/.local/state/omarchy/done && touch ~/.local/state/omarchy/done/first-run-user
(omarchy-theme-set "${1:-Tokyo Night}" >/tmp/theme.log 2>&1; echo theme-exit=$? >>/tmp/theme.log)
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
cat > ~/work/YOYO.md <<'EOM'
# Where you are

You are running in a terminal window on a Linux desktop: Hyprland with the Omarchy shell, inside a
browser tab. The person talking to you can see the whole desktop. You control it from your shell:

- Open a program as a window: `setsid -f foot -e bash -c '<command>' >/dev/null 2>&1` (foot is the terminal;
  a graphical program is started the same way without `foot -e`).
- List windows as JSON: `hyprctl -j clients`. The focused one: `hyprctl -j activewindow`.
- Act on windows: `hyprctl dispatch '<lua>'`, e.g. `hl.dsp.focus({ window = "class:foot" })`,
  `hl.dsp.window.close()`, `hl.dsp.window.fullscreen()`, `hl.dsp.focus({ workspace = "2" })`.
- Screenshot: `grim /tmp/shot.png`. Type into the focused window: `wtype 'text'`.
- Omarchy's own commands: `omarchy commands`, `omarchy theme list`, `omarchy theme set "<name>"`.

When asked to build something visible, write it under ~/work and open it in a new window beside you.
EOM
if [ "${YOYO_NET:-1}" = 1 ]; then cat >> ~/work/YOYO.md <<'EOM'

You have the internet (TCP only, through the person's computer; their local network is not reachable):
`curl` and `git clone` work, and `sudo apt-get install` too.
- Show a page to the person: `browser <url-or-file>` opens Chromium as a window (slow to start: wait for it).
- Read a page yourself, scripts run: `chromium --headless --dump-dom <url>`. A picture of it:
  `chromium --headless --screenshot=/tmp/page.png --window-size=1200,800 <url>`.
  Each headless start takes 10 to 15 seconds here, so run it under `timeout 60` and keep loops short.
  Never pass `--virtual-time-budget=0`: it hangs forever (use 1 or more).
- Drive the open browser: start it as `browser --remote-debugging-port=9222 <url>`, then the DevTools
  protocol is at http://127.0.0.1:9222/json.
EOM
else echo "There is no network here except the model." >> ~/work/YOYO.md; fi
# Which model, and its limits, come from the page (YOYO_PROVIDER, YOYO_MODEL, YOYO_FLAGS); the
# defaults are the OpenRouter model the spike started with.
: "${YOYO_FLAGS:=--disallowed-tools web_search --max-tokens 131072 --context-window 1000000}"
# The model: a relay on 127.0.0.1:11400 that hands each request to the page (host command llm-page).
(nohup python3 /tmp/llm-relay.py >/tmp/relay.log 2>&1 &)
(cd ~/work && OPENROUTER_API_KEY=unkernel API_KEY=unkernel nohup foot -e yoyo --yes $YOYO_FLAGS --provider "${YOYO_PROVIDER:-openrouter}" --base-url http://127.0.0.1:11400/v1 --model "${YOYO_MODEL:-deepseek/deepseek-v4.1-flash}" --allow-dir / --no-update-check >/tmp/foot.log 2>&1 &)
