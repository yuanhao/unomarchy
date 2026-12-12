#!/bin/bash
# Deploys unomarchy to Cloudflare: the page and the Worker, the system image to R2, the relay container.
#   bash deploy/deploy.sh                 # everything
#   SKIP_IMAGE=1 bash deploy/deploy.sh    # the page and Worker only (the image is already uploaded)
# Needs: wrangler logged in (npx wrangler login), Docker running (the relay is built as a container),
# a Workers Paid plan (containers), and a built image (arch.erofs, or IMAGE_FILE=desktop.erofs for the Debian one).
set -euo pipefail
cd "$(dirname "$0")"; ROOT=..; BUCKET=unomarchy-images; PART=$((32 * 1048576))
IMAGE_FILE="${IMAGE_FILE:-$ROOT/arch.erofs}"
W="npx --yes wrangler"

# The page: only what a visitor's browser needs.
rm -rf public; mkdir -p public/vendor/unkernel
cp $ROOT/index.html $ROOT/home.html $ROOT/home-desktop.jpg $ROOT/social-preview.png $ROOT/jetbrains-mono-latin.woff2 $ROOT/track.mjs $ROOT/version.mjs $ROOT/about.html $ROOT/options.html $ROOT/check.html $ROOT/app.mjs $ROOT/sw.js $ROOT/guest-start.sh public/
cp -R $ROOT/node_modules/unkernel/dist/. public/vendor/unkernel/
rm -f public/vendor/unkernel/cli.* public/vendor/unkernel/node.* public/vendor/unkernel/*.d.mts
# The page-drawn shell (fast.html) and the Wayland compositor it places windows with (wland, its client part).
cp $ROOT/fast.html $ROOT/fast.mjs $ROOT/fast-wm.mjs $ROOT/fast-menu.mjs $ROOT/fast-apps.mjs $ROOT/fast-picker.mjs $ROOT/fast-bt.mjs $ROOT/fast-extra.mjs $ROOT/fast-panels.mjs $ROOT/fast-unavailable.mjs $ROOT/fast-lock.mjs $ROOT/guest-fast.sh public/
for f in $ROOT/addon-*.txz.[0-9]; do [ -f "$f" ] && cp "$f" public/; done   # add-ons fetched on first use, in parts (ffmpeg)
[ -f $ROOT/addon.txz ] && cp $ROOT/addon.txz public/   # sound and libva for images built without them (tools/make-addon.sh)
mkdir -p public/vendor/wland; cp -R $ROOT/node_modules/wland/dist/. public/vendor/wland/
rm -f public/vendor/wland/cli.* public/vendor/wland/*.d.mts
[ -f "${IMAGE_FILE%.erofs}.packages.txt" ] && cp "${IMAGE_FILE%.erofs}.packages.txt" public/packages.txt
find public -size +25M -print | grep . && { echo "a page file is over the 25 MiB asset limit"; exit 1; } || true

# The image: named by its content, split into parts, uploaded once.
sha=$(shasum -a 256 "$IMAGE_FILE" | cut -d' ' -f1); size=$(stat -f%z "$IMAGE_FILE" 2>/dev/null || stat -c%s "$IMAGE_FILE"); name="$(basename "$IMAGE_FILE" .erofs)-${sha:0:12}.erofs"
if [ -z "${SKIP_IMAGE:-}" ]; then
  $W r2 bucket create $BUCKET 2>&1 | grep -qiE "created|already exists" || $W r2 bucket list | grep -q "$BUCKET" || { echo "could not create the bucket $BUCKET"; exit 1; }
  # put FILE NAME: store a file in the bucket as equal parts under NAME, with a manifest written last
  # (its presence means the object is complete). wrangler uploads at most 315 MB per object.
  put() { local file=$1 key=$2 sum bytes tmp n i
    if $W r2 object get "$BUCKET/$key/manifest.json" --remote --pipe >/dev/null 2>&1; then echo "$key is already uploaded"; return; fi
    sum=$(shasum -a 256 "$file" | cut -d' ' -f1); bytes=$(stat -f%z "$file" 2>/dev/null || stat -c%s "$file"); tmp=$(mktemp -d)
    python3 -I -c "
import sys
f=open(sys.argv[1],'rb'); i=0
while True:
    b=f.read($PART)
    if not b: break
    open('%s/part-%04d'%(sys.argv[2],i),'wb').write(b); i+=1" "$file" "$tmp"
    n=$(ls "$tmp" | wc -l | tr -d ' '); i=0
    for f in "$tmp"/part-*; do i=$((i + 1)); echo "$key: part $i of $n"; for try in 1 2 3; do $W r2 object put "$BUCKET/$key/$(basename "$f")" --file "$f" --remote >/dev/null 2>&1 && break; [ $try = 3 ] && { echo "upload failed"; exit 1; }; sleep 3; done; done
    printf '{"size":%s,"part":%s,"sha256":"%s"}' "$bytes" "$PART" "$sum" > "$tmp/manifest.json"
    $W r2 object put "$BUCKET/$key/manifest.json" --file "$tmp/manifest.json" --content-type application/json --remote >/dev/null
    rm -rf "$tmp"; }
  put "$IMAGE_FILE" "$name"
  # The boot pack (tools/make-pack.mjs): what a start reads, fetched in one stream by the service worker.
  [ -f "${IMAGE_FILE%.erofs}.fast.pack" ] && put "${IMAGE_FILE%.erofs}.fast.pack" "${name%.erofs}.fast.pack"   # the fast page's own, smaller pack (make-pack.mjs --fast)
  [ -f "${IMAGE_FILE%.erofs}.more.pack" ] && put "${IMAGE_FILE%.erofs}.more.pack" "${name%.erofs}.more.pack"
  [ -f "${IMAGE_FILE%.erofs}.pack" ] && put "${IMAGE_FILE%.erofs}.pack" "${name%.erofs}.pack" || echo "NOTE: no boot pack beside the image; starts will be slower (node tools/make-pack.mjs)"
fi

# The pass that signs a visitor's check; made once, never printed.
$W secret list 2>/dev/null | grep -q PASS_SECRET || openssl rand -hex 32 | $W secret put PASS_SECRET >/dev/null 2>&1 || true
$W deploy --var "IMAGE:$name" --var "START_BYTES:${START_BYTES:-$(stat -f%z "${IMAGE_FILE%.erofs}.pack" 2>/dev/null || stat -c%s "${IMAGE_FILE%.erofs}.pack" 2>/dev/null || echo 330000000)}"
$W secret list 2>/dev/null | grep -q PASS_SECRET || { openssl rand -hex 32 | $W secret put PASS_SECRET >/dev/null; echo "PASS_SECRET set"; }
$W secret list 2>/dev/null | grep -q TURNSTILE_SECRET || echo "NOTE: no human check is configured (TURNSTILE_SITEKEY, TURNSTILE_SECRET): the relay admits anyone. See README."
