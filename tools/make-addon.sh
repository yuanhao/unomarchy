#!/bin/bash
# Builds addon.txz: the files of packages an image built before build-arch.sh installed them lacks (tools/addon.urls):
# PipeWire's ALSA and PulseAudio halves and what they link, for sound, and libva, for video decoding in the browser. The fast page
# unpacks it over / at start when the image has no pipewire-pulse. The versions are pinned to the image's PipeWire;
# refresh the list with `pacman -Sp pipewire-audio pipewire-pulse libva` inside the machine after an image rebuild.
# `make-addon.sh mise` packs the mise release binary (tools/mise.urls), `make-addon.sh capture` tesseract and zbar.
# `make-addon.sh ffmpeg` builds addon-ffmpeg.txz from tools/ffmpeg.urls the same way: ffmpeg and the 52 packages it needs
# that the image lacks (`pacman -Sp ffmpeg`). The page fetches that one only when something first runs ffmpeg.
set -euo pipefail
N=${1:-}; LIST=${N:-addon}.urls; OUT=addon${N:+-$N}.txz
ROOT=$(cd "$(dirname "$0")/.." && pwd); D=$ROOT/.cache/addon${N:+-$N}; rm -rf "$D/root"; mkdir -p "$D/pkg" "$D/root"
while read -r u; do [ -n "$u" ] || continue; f="$D/pkg/$(basename "$u")"
  [ -s "$f" ] || { curl -fsSL --retry 3 -o "$f.tmp" "${u//:1./%3A1.}"; mv "$f.tmp" "$f"; }
  # A release tarball that is not a pacman package (mise): its bin/ goes to usr/bin.
  case "$u" in *.pkg.tar.*) ;; *) mkdir -p "$D/x" "$D/root/usr/bin"; tar -xf "$f" -C "$D/x"; cp "$D"/x/*/bin/* "$D/root/usr/bin/"; rm -rf "$D/x"; continue ;; esac
  tar -xf "$f" -C "$D/root" --exclude '.PKGINFO' --exclude '.MTREE' --exclude '.BUILDINFO' --exclude '.INSTALL' \
    --exclude 'usr/share/man' --exclude 'usr/share/doc' --exclude 'usr/include' --exclude 'usr/lib/pkgconfig' --exclude 'usr/share/locale'
done < "$ROOT/tools/$LIST"
COPYFILE_DISABLE=1 tar -cJf "$ROOT/$OUT" --no-xattrs --uid 0 --gid 0 --uname root --gname root -C "$D/root" $(cd "$D/root" && ls -d usr etc 2>/dev/null)
# A host that caps a file at 25 MiB (Workers assets) gets it in 20 MB parts, which the page joins: NAME.0, NAME.1, …
rm -f "$ROOT/$OUT".[0-9]; [ -n "$N" ] && (cd "$ROOT" && split -b 20000000 -d -a 1 "$OUT" "$OUT.")
ls -l "$ROOT/$OUT"*
