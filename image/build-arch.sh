#!/bin/bash
# unomarchy on a real Arch base: Arch Linux ARM (aarch64) with pacman, made into an image unkernel boots.
# Runs inside a debian:trixie arm64 container (it only supplies tar, curl and mkfs.erofs):
#   docker run --rm --privileged -v $PWD:/w debian:trixie bash /w/image/build-arch.sh     # -> arch.erofs
# It needs about 6 GB free: 2 GB of downloads kept in .cache, the tree (3 GB, in Docker's disk) and the image.
# STAGE=1: Arch and unkernel's init only (boots to a shell). STAGE=2: + Hyprland, foot, Quickshell.
# STAGE=3 (default): + Omarchy from its own package, fonts, a browser, yoyo, and the user's home prepared.
set -euo pipefail
STAGE="${STAGE:-3}"; R=/tmp/fs; C=/w/.cache; mkdir -p $C
apt-get update -qq >/dev/null && apt-get install -y -qq erofs-utils libarchive-tools curl ca-certificates procps patch >/dev/null 2>&1
TB=$C/ArchLinuxARM-aarch64-latest.tar.gz
[ -s $TB ] || { curl -fsSL --retry 3 -o $TB.tmp http://os.archlinuxarm.org/os/ArchLinuxARM-aarch64-latest.tar.gz; mv $TB.tmp $TB; }
sha256sum $TB | cut -c1-64
rm -rf $R && mkdir -p $R && bsdtar -xpf $TB -C $R
[ "${FREE:-0}" != 1 ] || rm -f $TB   # FREE=1: a build on a nearly full disk gives the downloads back as it goes
mount -t proc proc $R/proc; mount --bind /dev $R/dev; mount -t sysfs sys $R/sys
rm -f $R/etc/resolv.conf; cp /etc/resolv.conf $R/etc/resolv.conf
ch() { chroot $R /usr/bin/env -i HOME=/root PATH=/usr/bin TERM=dumb "$@"; }
# pacman in a chroot: no sandbox user switching (Landlock is not there), package cache kept between builds.
sed -i 's/^#\?DisableSandbox.*/DisableSandbox/; s/^CheckSpace/#CheckSpace/' $R/etc/pacman.conf; grep -q '^DisableSandbox' $R/etc/pacman.conf || sed -i '/^\[options\]/a DisableSandbox' $R/etc/pacman.conf
mkdir -p $C/pkg $R/var/cache/pacman/pkg; mount --bind $C/pkg $R/var/cache/pacman/pkg
ch pacman-key --init >/dev/null 2>&1; ch pacman-key --populate archlinuxarm >/dev/null 2>&1
# This machine has unkernel's kernel: the image needs none, nor firmware, nor a boot loader.
ch sh -c 'pacman -Rdd --noconfirm $(pacman -Qq | grep -E "^(linux-aarch64|linux-firmware.*|mkinitcpio.*)$")' >/dev/null 2>&1 || true
rm -rf $R/boot/* $R/usr/lib/firmware $R/usr/lib/modules
if [ "$STAGE" -ge 2 ]; then
  # Omarchy's own pacman setup for aarch64: its package repository first, then Arch Linux ARM through
  # Omarchy's mirror (vendor/omarchy/default/pacman/aarch64). The same two files an Omarchy install ends with.
  O=/w/vendor/omarchy
  cp $O/default/pacman/aarch64/pacman-${CHANNEL:-stable}.conf $R/etc/pacman.conf
  cp $O/default/pacman/aarch64/mirrorlist-${CHANNEL:-stable} $R/etc/pacman.d/mirrorlist
  # Not Omarchy's: no Landlock sandbox and no disk-space check, neither works in the build chroot or the guest.
  sed -i 's/^CheckSpace/#CheckSpace/; s/^DownloadUser/#DownloadUser/; /^\[options\]/a DisableSandbox' $R/etc/pacman.conf
  # No manual pages, documentation or translations, as Arch's own container image does it.
  sed -i '/^\[options\]/a NoExtract = usr/share/man/* usr/share/doc/* usr/share/gtk-doc/* usr/share/info/* usr/share/locale/* !usr/share/locale/locale.alias !usr/share/locale/en_US/* usr/share/i18n/locales/* !usr/share/i18n/locales/en_US !usr/share/i18n/locales/C !usr/share/i18n/locales/i18n* !usr/share/i18n/locales/iso14651_t1* !usr/share/i18n/locales/translit_*' $R/etc/pacman.conf
  rm -rf $R/usr/share/man/* $R/usr/share/doc/* $R/usr/share/info/* $R/usr/share/gtk-doc; find $R/usr/share/locale -mindepth 1 -maxdepth 1 ! -name locale.alias ! -name en_US -exec rm -rf {} +
  # Omarchy's package signing key, the way bin/omarchy-update-keyring gets it: by WKD, then signed locally.
  OKEY=40DFB630FF42BCFFB047046CF0134EE680CAC571
  ch sh -c "export GNUPGHOME=\$(mktemp -d); gpg --batch --quiet --auto-key-locate clear,nodefault,wkd --locate-external-keys pkgs@omarchy.org >/dev/null 2>&1; gpg --batch --export $OKEY > /tmp/omarchy.gpg; gpgconf --kill all; [ -s /tmp/omarchy.gpg ]"
  ch pacman-key --add /tmp/omarchy.gpg >/dev/null 2>&1; ch pacman-key --lsign-key $OKEY >/dev/null 2>&1; rm -f $R/tmp/omarchy.gpg
fi
ch pacman -Syu --noconfirm --needed sudo 2>&1 | tail -2
if [ "$STAGE" = 2 ]; then
  ch pacman -S --noconfirm --needed hyprland foot quickshell mesa grim wtype jq python 2>&1 | tail -3
elif [ "$STAGE" -ge 3 ]; then
  # Omarchy itself, as its own package (it depends on Hyprland, Quickshell, uwsm and the rest), then what
  # this page drives it with: a terminal, the GL driver, screenshots and typing, a browser.
  # First the font Omarchy uses: sway (which omarchy depends on) wants "a font", and pacman's default choice is a 320 MB one.
  ch pacman -S --noconfirm --needed ttf-jetbrains-mono-nerd-basic 2>&1 | tail -1
  ch pacman -S --noconfirm --needed omarchy foot mesa grim wtype wl-clipboard imagemagick gawk noto-fonts-emoji fontconfig curl 2>&1 | tail -3
  # Omarchy's own build of Chromium, from its repository (409 MB installed). BROWSER=0 leaves it out.
  [ "${BROWSER:-1}" = 0 ] || ch pacman -S --noconfirm --needed chromium 2>&1 | tail -2
  # What makes Omarchy's terminal look like Omarchy's (its bashrc uses them when they are there); from omarchy-base.packages.
  ch pacman -S --noconfirm --needed starship eza fzf zoxide bat fastfetch btop 2>&1 | tail -1 || true
  # Sound: unkernel's card is plain ALSA; PipeWire drives it and speaks PulseAudio to the browser and the players.
  ch pacman -S --noconfirm --needed pipewire-audio pipewire-pulse 2>&1 | tail -1 || true
  # Video: libva loads unkernel's driver (kw_drv_video.so, in the kw layer), which decodes in the browser's own decoder.
  ch pacman -S --noconfirm --needed libva 2>&1 | tail -1 || true
  # BlueZ: unkernel gives the machine a Bluetooth adapter whose radio is the browser's Web Bluetooth (fast-bt.mjs).
  ch pacman -S --noconfirm --needed bluez bluez-utils 2>&1 | tail -1 || true
  # What Omarchy's shell starts and expects from its installer's package list (omarchy-base.packages).
  # Without python-gobject two of its helpers crash and are restarted every five seconds, which was half
  # of all the processor work in this machine; without qt6-imageformats the wallpaper (webp) is not drawn.
  ch pacman -S --noconfirm --needed python-gobject qt6-imageformats 2>&1 | tail -1
  # The Wayland relay of unkernel's page-side compositor (wland), for the page-drawn shell (fast.html):
  # with it an app's window is drawn by the page, with no compositor in the machine. unkernel ships it
  # in its Debian image only, so it is taken from there (tools/fetch-base.mjs -> debian-base.erofs).
  if [ -f /w/debian-base.erofs ] && dump.erofs --cat --path=/usr/lib/kw/wlandr /w/debian-base.erofs > /tmp/wlandr 2>/dev/null && [ -s /tmp/wlandr ]; then
    install -D -m 755 /tmp/wlandr $R/usr/lib/kw/wlandr && echo "wland relay: $(stat -c %s /tmp/wlandr) bytes"
  else echo "WARNING: no wland relay (debian-base.erofs missing or unreadable); fast.html will not open windows"; fi
  # unomarchy's own patches to the image's copy of Omarchy (image/patches/*.patch, each says why). One that
  # no longer applies, after an Omarchy update, is left out with a warning: the image is then stock there.
  for p in /w/image/patches/*.patch; do [ -e "$p" ] || continue
    if patch -d $R/usr/share/omarchy -p1 -s --dry-run < "$p" >/dev/null 2>&1; then patch -d $R/usr/share/omarchy -p1 -s < "$p" && echo "patched: $(basename $p)"
    else echo "WARNING: $(basename $p) does not apply to this Omarchy ($(ch pacman -Q omarchy 2>/dev/null)); left out"; fi
  done
  # sway (a dependency of omarchy) asks for "a font" and pacman's default answer is this 320 MB CJK one,
  # even with Omarchy's own font installed first. Nothing here uses it.
  ch pacman -Rdd --noconfirm maplemono-nf-cn >/dev/null 2>&1 || true
  ch pacman -Ql omarchy | awk '{print $2}' | cut -d/ -f1-4 | sort | uniq -c | sort -rn | sed -n 1,12p   # not head: it closes the pipe early, which pipefail counts as a failure
  install -m 755 /w/yoyo.bin $R/usr/local/bin/yoyo
fi
# ---- what unkernel asks of an image (its guest/README.md, "Adding a distro") ----
echo omarchy > $R/etc/hostname
echo arch > $R/usr/lib/kw-distro; echo "arch-$(date +%Y%m%d)" > $R/usr/lib/kw-image
install -D -m 755 /w/image/arch/kw-init $R/usr/local/sbin/kw-init
ch userdel -r alarm 2>/dev/null || true
ch useradd -m -u 1000 -s /bin/bash -G wheel,audio,video,input user
printf '# unkernel: the image'"'"'s user is its administrator.\nuser ALL=(ALL:ALL) NOPASSWD: ALL\n' > $R/etc/sudoers.d/kw-user; chmod 440 $R/etc/sudoers.d/kw-user
grep -q kw/shrc $R/etc/bash.bashrc || echo '[ -r /usr/lib/kw/shrc ] && . /usr/lib/kw/shrc' >> $R/etc/bash.bashrc
ch pacman -Q | wc -l; ch pacman -Q omarchy hyprland foot quickshell mesa 2>&1 || true
if [ "$STAGE" -ge 3 ]; then
  # yoyo in the launcher (SUPER+Space) like any terminal program; its own first-run setup asks for the model.
  mkdir -p $R/usr/local/share/applications
  printf '[Desktop Entry]\nType=Application\nName=yoyo\nComment=A coding agent that grows up in public\nExec=foot -D /home/user/work -e yoyo\nIcon=utilities-terminal\nCategories=Development;\n' > $R/usr/local/share/applications/yoyo.desktop
  # The user's home, prepared once here instead of at every start (guest-start.sh, part 1).
  install -D -m 755 /w/site/guest-start.sh $R/usr/local/lib/unomarchy-start.sh
  chroot $R su user -c 'cd ~ && UNOMARCHY_PREPARE=1 bash /usr/local/lib/unomarchy-start.sh' 2>&1 | grep -v 'unable to resolve host' || true
  test -e $R/home/user/.local/state/unomarchy/home-ready && test -e $R/home/user/.local/state/omarchy/current/theme/colors.toml || { echo 'the home was not prepared'; cat $R/tmp/theme.log; exit 1; }
  rm -rf $R/tmp/theme.log $R/run/user; pkill -u 1000 2>/dev/null || true
  # What is in the image, by package and version: published beside it (see about.html).
  ch pacman -Q | tr ' ' '\t' > "/w/$(basename "${OUT:-arch.erofs}" .erofs).packages.txt"
fi
ch sh -c 'pacman -Qi | awk "/^Name/{n=\$3} /^Installed Size/{print \$4\$5, n}" | sort -hr | head -25' || true
umount $R/var/cache/pacman/pkg; [ "${FREE:-0}" != 1 ] || rm -rf $C/pkg; rm -f $R/etc/resolv.conf; : > $R/etc/resolv.conf
# pacman-key leaves a gpg-agent holding /dev.
pkill -x gpg-agent 2>/dev/null || true; pkill -x dirmngr 2>/dev/null || true; pkill -x keyboxd 2>/dev/null || true; sleep 1
umount -l $R/sys $R/dev $R/proc
du -sh $R
OUT="/w/${OUT:-arch.erofs}"; rm -f "$OUT.tmp"
# ---- the image ----
# What a start reads is brought to the browser in one stream by the boot pack (tools/make-pack.mjs),
# so the image itself needs no special layout.
mkfs.erofs -zzstd -L kwroot -Efragments,dedupe -C65536 "$OUT.tmp" $R >/dev/null 2>&1
mv -f "$OUT.tmp" "$OUT"; ls -la "$OUT"
