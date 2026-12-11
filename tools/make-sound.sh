#!/bin/bash
# Builds sound.txz: the files of the packages that give the machine working sound (tools/sound.urls: PipeWire's
# ALSA and PulseAudio halves and what they link), for images built before build-arch.sh installed them. The fast page
# unpacks it over / at start when the image has no pipewire-pulse. The versions are pinned to the image's PipeWire;
# refresh the list with `pacman -Sp pipewire-audio pipewire-pulse` inside the machine after an image rebuild.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd); D=$ROOT/.cache/sound; rm -rf "$D/root"; mkdir -p "$D/pkg" "$D/root"
while read -r u; do [ -n "$u" ] || continue; f="$D/pkg/$(basename "$u")"
  [ -s "$f" ] || { curl -fsSL --retry 3 -o "$f.tmp" "${u//:1./%3A1.}"; mv "$f.tmp" "$f"; }
  tar -xf "$f" -C "$D/root" --exclude '.PKGINFO' --exclude '.MTREE' --exclude '.BUILDINFO' --exclude '.INSTALL' \
    --exclude 'usr/share/man' --exclude 'usr/share/doc' --exclude 'usr/include' --exclude 'usr/lib/pkgconfig' --exclude 'usr/share/locale'
done < "$ROOT/tools/sound.urls"
COPYFILE_DISABLE=1 tar -cJf "$ROOT/sound.txz" --no-xattrs --uid 0 --gid 0 --uname root --gname root -C "$D/root" usr etc
ls -l "$ROOT/sound.txz"
