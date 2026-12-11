#!/bin/bash
# Builds addon.txz: the files of packages an image built before build-arch.sh installed them lacks (tools/addon.urls):
# PipeWire's ALSA and PulseAudio halves and what they link, for sound, and libva, for video decoding in the browser. The fast page
# unpacks it over / at start when the image has no pipewire-pulse. The versions are pinned to the image's PipeWire;
# refresh the list with `pacman -Sp pipewire-audio pipewire-pulse libva` inside the machine after an image rebuild.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd); D=$ROOT/.cache/addon; rm -rf "$D/root"; mkdir -p "$D/pkg" "$D/root"
while read -r u; do [ -n "$u" ] || continue; f="$D/pkg/$(basename "$u")"
  [ -s "$f" ] || { curl -fsSL --retry 3 -o "$f.tmp" "${u//:1./%3A1.}"; mv "$f.tmp" "$f"; }
  tar -xf "$f" -C "$D/root" --exclude '.PKGINFO' --exclude '.MTREE' --exclude '.BUILDINFO' --exclude '.INSTALL' \
    --exclude 'usr/share/man' --exclude 'usr/share/doc' --exclude 'usr/include' --exclude 'usr/lib/pkgconfig' --exclude 'usr/share/locale'
done < "$ROOT/tools/addon.urls"
COPYFILE_DISABLE=1 tar -cJf "$ROOT/addon.txz" --no-xattrs --uid 0 --gid 0 --uname root --gname root -C "$D/root" usr etc
ls -l "$ROOT/addon.txz"
