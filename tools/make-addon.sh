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
  # pacman's own record of the package (/var/lib/pacman/local), so that it knows these files: without it any later
  # `pacman -S` of something that needs one of these packages stops at "exists in filesystem".
  mkdir -p "$D/meta"; tar -xf "$f" -C "$D/meta" .PKGINFO .MTREE 2>/dev/null || tar -xf "$f" -C "$D/meta" .PKGINFO
  tar -tf "$f" | grep -v '^\.' | LC_ALL=C sort > "$D/meta/files"
  python3 -I - "$D/meta" "$D/root/var/lib/pacman/local" <<'PYEOF'
import os, shutil, sys, time
meta, local = sys.argv[1], sys.argv[2]; info = {}
for line in open(os.path.join(meta, ".PKGINFO"), encoding="utf-8"):
    if line.startswith("#") or " = " not in line: continue
    k, v = line.rstrip("\n").split(" = ", 1); info.setdefault(k, []).append(v)
one = lambda k: info.get(k, [""])[0]
d = os.path.join(local, f"{one('pkgname')}-{one('pkgver')}"); os.makedirs(d, exist_ok=True)
fields = [("NAME", [one("pkgname")]), ("VERSION", [one("pkgver")]), ("BASE", info.get("pkgbase", [])), ("DESC", info.get("pkgdesc", [])), ("URL", info.get("url", [])), ("ARCH", info.get("arch", [])),
          ("BUILDDATE", info.get("builddate", [])), ("INSTALLDATE", [str(int(time.time()))]), ("PACKAGER", info.get("packager", [])), ("SIZE", info.get("size", [])), ("REASON", ["1"]),
          ("LICENSE", info.get("license", [])), ("VALIDATION", ["none"]), ("REPLACES", info.get("replaces", [])), ("DEPENDS", info.get("depend", [])), ("OPTDEPENDS", info.get("optdepend", [])),
          ("CONFLICTS", info.get("conflict", [])), ("PROVIDES", info.get("provides", []))]
open(os.path.join(d, "desc"), "w", encoding="utf-8").write("".join(f"%{k}%\n" + "\n".join(v) + "\n\n" for k, v in fields if v))
open(os.path.join(d, "files"), "w", encoding="utf-8").write("%FILES%\n" + open(os.path.join(meta, "files"), encoding="utf-8").read() + "\n")
if os.path.exists(os.path.join(meta, ".MTREE")): shutil.copy(os.path.join(meta, ".MTREE"), os.path.join(d, "mtree"))
PYEOF
  rm -rf "$D/meta"
done < "$ROOT/tools/$LIST"
COPYFILE_DISABLE=1 tar -cJf "$ROOT/$OUT" --no-xattrs --uid 0 --gid 0 --uname root --gname root -C "$D/root" $(cd "$D/root" && ls -d usr etc var 2>/dev/null)
# A host that caps a file at 25 MiB (Workers assets) gets it in 20 MB parts, which the page joins: NAME.0, NAME.1, …
rm -f "$ROOT/$OUT".[0-9]; [ -n "$N" ] && (cd "$ROOT" && split -b 20000000 -d -a 1 "$OUT" "$OUT.")
ls -l "$ROOT/$OUT"*
