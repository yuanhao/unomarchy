#!/bin/bash
# Spike: unkernel's Debian image plus a Hyprland desktop. Runs inside a debian:trixie arm64 container
# (see the docker line in README.md). Output: /w/desktop.erofs
set -euo pipefail
apt-get update -qq >/dev/null && apt-get install -y -qq erofs-utils procps >/dev/null 2>&1
rm -rf /tmp/fs && fsck.erofs --extract=/tmp/fs /w/debian-base.erofs >/dev/null
R=/tmp/fs
mount -t proc proc $R/proc; mount --bind /dev $R/dev; cp /etc/resolv.conf $R/etc/resolv.conf.spike
mv $R/etc/resolv.conf $R/etc/resolv.conf.kw 2>/dev/null || true; cp /etc/resolv.conf $R/etc/resolv.conf
cat > $R/etc/apt/sources.list.d/backports.sources <<EOS
Types: deb
URIs: http://deb.debian.org/debian
Suites: trixie-backports
Components: main
Signed-By: /usr/share/keyrings/debian-archive-keyring.pgp

Types: deb
URIs: http://deb.debian.org/debian
Suites: forky
Components: main
Signed-By: /usr/share/keyrings/debian-archive-keyring.pgp
EOS
# Omarchy's Lua config needs Hyprland 0.57; trixie-backports has 0.55. Take the desktop from forky, the rest stays trixie.
printf 'Package: *\nPin: release n=forky\nPin-Priority: 100\n' > $R/etc/apt/preferences.d/forky
export DEBIAN_FRONTEND=noninteractive
chroot $R apt-get update -qq
chroot $R apt-get install -y -qq --no-install-recommends -t forky hyprland hyprland-guiutils quickshell
chroot $R apt-get install -y -qq --no-install-recommends -t forky foot seatd grim wtype wlrctl jq \
  libgl1-mesa-dri libegl-mesa0 libgles2 libgbm1 mesa-utils kmscube fonts-dejavu-core fonts-jetbrains-mono xkb-data
chroot $R apt-get install -y -qq --no-install-recommends -t forky dbus python3 imagemagick \
  qml6-module-qtquick-controls qml6-module-qtquick-layouts qml6-module-qtquick-shapes qml6-module-qtquick-effects \
  qml6-module-qtqml-models qml6-module-qtquick-window qml6-module-qtqml-workerscript qml6-module-qtquick-templates \
  qt6-svg-plugins qt6-wayland qt6-image-formats-plugins libpipewire-0.3-0t64
# Omarchy itself (MIT), at the path its own configs fall back to.
mkdir -p $R/usr/share/omarchy
tar -C /w/vendor/omarchy --exclude=.git --exclude=manual --exclude=docs --exclude=test --exclude=oligarchy-tests --exclude=plans -cf - . | tar -C $R/usr/share/omarchy -xf -
du -sh $R/usr/share/omarchy
chroot $R apt-get install -y -qq --no-install-recommends -t forky gawk udev wl-clipboard fonts-noto-color-emoji inotify-tools fontconfig curl xz-utils ca-certificates
# A web browser: Chromium, the one Omarchy ships. From trixie (not forky) so it matches the base
# image's libraries. Omarchy's own launcher needs systemd and uwsm, which this guest lacks, so
# `browser` is a small wrapper; the flags live where Debian's chromium script reads them.
chroot $R apt-get install -y -qq --no-install-recommends chromium chromium-sandbox fonts-liberation
cat > $R/etc/chromium.d/unomarchy <<'EOC'
export CHROMIUM_FLAGS="$CHROMIUM_FLAGS --ozone-platform=wayland --no-first-run --no-default-browser-check --password-store=basic --disable-background-networking --disable-component-update --disable-sync"
EOC
printf '#!/bin/sh\n# Open a web page in a window: browser [url]\n[ -f "$HOME/.desktop-env" ] && . "$HOME/.desktop-env"\nexec setsid -f chromium "$@" >/tmp/chromium.log 2>&1\n' > $R/usr/local/bin/browser; chmod +x $R/usr/local/bin/browser
chroot $R chromium --version || true
# Fonts Omarchy expects: its own icon font, and JetBrainsMono Nerd Font (OFL) for the bar and the terminal.
mkdir -p $R/usr/share/fonts/omarchy $R/usr/share/fonts/nerd
cp /w/vendor/omarchy/default/fonts/omarchy/omarchy.ttf $R/usr/share/fonts/omarchy/
cp /w/vendor/omarchy/default/fontconfig/conf.avail/50-omarchy.conf $R/etc/fonts/conf.d/
chroot $R sh -c 'curl -fsSL https://github.com/ryanoasis/nerd-fonts/releases/latest/download/JetBrainsMono.tar.xz | tar -xJ -C /usr/share/fonts/nerd --wildcards "JetBrainsMonoNerdFont-Regular.ttf" "JetBrainsMonoNerdFont-Bold.ttf" "JetBrainsMonoNerdFont-Italic.ttf"'
chroot $R fc-cache -f; chroot $R fc-list | grep -ciE "nerd|omarchy"
# yoyo himself (static aarch64 binary from image/build-yoyo.sh).
install -m 755 /w/yoyo.bin $R/usr/local/bin/yoyo
# In the launcher (SUPER+Space) like any terminal program; its own first-run setup asks for the model.
mkdir -p $R/usr/local/share/applications
printf '[Desktop Entry]\nType=Application\nName=yoyo\nComment=A coding agent that grows up in public\nExec=foot -D /home/user/work -e yoyo\nIcon=utilities-terminal\nCategories=Development;\n' > $R/usr/local/share/applications/yoyo.desktop
# The user's home, prepared once here instead of at every start (guest-start.sh, part 1).
install -m 755 /w/site/guest-start.sh $R/usr/local/lib/unomarchy-start.sh 2>/dev/null || { mkdir -p $R/usr/local/lib && install -m 755 /w/site/guest-start.sh $R/usr/local/lib/unomarchy-start.sh; }
chroot $R su user -c 'cd ~ && UNOMARCHY_PREPARE=1 bash /usr/local/lib/unomarchy-start.sh' 2>&1 | grep -v 'unable to resolve host' || true
test -e $R/home/user/.local/state/unomarchy/home-ready && test -e $R/home/user/.local/state/omarchy/current/theme/colors.toml || { echo 'the home was not prepared'; cat $R/tmp/theme.log; exit 1; }
rm -rf $R/tmp/theme.log $R/run/user
chroot $R apt-get clean; rm -rf $R/var/lib/apt/lists/*
# What is in the image, by package, version and source package: published beside it (see about.html).
chroot $R dpkg-query -W -f '${Package}\t${Version}\t${source:Package}\n' > "/w/$(basename "${OUT:-desktop.erofs}" .erofs).packages.txt"
chroot $R dpkg -l hyprland quickshell foot | tail -3
rm $R/etc/resolv.conf $R/etc/resolv.conf.spike; mv $R/etc/resolv.conf.kw $R/etc/resolv.conf 2>/dev/null
# The theme step may leave a helper running in the chroot; it must not hold the mounts.
pkill -u 1000 2>/dev/null || true; sleep 1; pkill -9 -u 1000 2>/dev/null || true
umount $R/dev $R/proc 2>/dev/null || umount -l $R/dev $R/proc
du -sh $R
# Written under a temporary name and moved into place: the server may be handing the old
# image to an open tab, and a half-written file under that tab breaks its session.
# OUT=other.erofs builds beside the image in use without replacing it.
OUT="/w/${OUT:-desktop.erofs}"
rm -f "$OUT.tmp"
mkfs.erofs -zzstd -L kwroot -Efragments,dedupe -C65536 "$OUT.tmp" $R >/dev/null
mv -f "$OUT.tmp" "$OUT"
ls -la "$OUT"
