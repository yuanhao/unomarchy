#!/bin/bash
# Deploys unomarchy to Cloudflare: the page and the Worker, and the system image to R2.
#   bash deploy/deploy.sh                 # everything
#   SKIP_IMAGE=1 bash deploy/deploy.sh    # the page and Worker only (the image is already uploaded)
# Needs: wrangler logged in (npx wrangler login) and a built image (arch.erofs, or IMAGE_FILE=desktop.erofs for the Debian one).
set -euo pipefail
cd "$(dirname "$0")"; ROOT=..; BUCKET=unomarchy-images; PART=$((32 * 1048576))
IMAGE_FILE="${IMAGE_FILE:-$ROOT/arch.erofs}"
W="npx --yes wrangler"
# Follow symlinks to local image and pack files, including on macOS.
file_bytes() { node -p 'require("node:fs").statSync(process.argv[1]).size' -- "$1"; }
sha=$(shasum -a 256 "$IMAGE_FILE" | cut -d' ' -f1)
name="$(basename "$IMAGE_FILE" .erofs)-${sha:0:12}.erofs"

# The release command supplies the live image name for a page-only update.
# Publishing the wrong name would switch disks even if no image was uploaded.
if [ -n "${SKIP_IMAGE:-}" ] && [ -n "${EXPECTED_IMAGE:-}" ] && [ "$name" != "$EXPECTED_IMAGE" ]; then
  echo "The live site uses $EXPECTED_IMAGE. Select its matching IMAGE_FILE instead of $name." >&2
  exit 1
fi

# Optional small-chunk packs stay independent from the original fast and full
# packs. A page-only rollout may opt in after both matching objects are present.
if [ -z "${SKIP_IMAGE:-}" ]; then
  for mode in compact solo; do
    case "$mode" in compact) enabled="${COMPACT_PACK:-0}" ;; solo) enabled="${SOLO_PACK:-0}" ;; esac
    if [ "$enabled" = 1 ] && [ ! -s "${IMAGE_FILE%.erofs}.$mode.pack" ]; then
      echo "Missing $mode pack. Run node tools/make-compact-packs.mjs for this image first." >&2
      exit 1
    fi
  done
fi

# The page: only what a visitor's browser needs.
rm -rf public; mkdir -p public/vendor/unkernel
cp -R $ROOT/site/. public/   # the pages, their modules and assets, and the two scripts the machine runs at start
# The relay a visitor runs on their own computer: the starter script, and the program as one readable file.
cp $ROOT/relay/relay.sh public/relay.sh; node $ROOT/tools/build-relay.mjs "$PWD/public/relay.mjs" >/dev/null
cp -R $ROOT/node_modules/unkernel/dist/. public/vendor/unkernel/
rm -f public/vendor/unkernel/cli.* public/vendor/unkernel/node.* public/vendor/unkernel/*.d.mts
for f in $ROOT/addon-*.txz.[0-9]; do [ -f "$f" ] && cp "$f" public/; done   # add-ons fetched on first use, in parts (ffmpeg)
[ -f $ROOT/addon.txz ] && cp $ROOT/addon.txz public/   # sound and libva for images built without them (tools/make-addon.sh)
mkdir -p public/vendor/wland; cp -R $ROOT/node_modules/wland/dist/. public/vendor/wland/
rm -f public/vendor/wland/cli.* public/vendor/wland/*.d.mts
[ -f "${IMAGE_FILE%.erofs}.packages.txt" ] && cp "${IMAGE_FILE%.erofs}.packages.txt" public/packages.txt
find public -size +25M -print | grep . && { echo "a page file is over the 25 MiB asset limit"; exit 1; } || true

if [ -z "${SKIP_IMAGE:-}" ]; then
  $W r2 bucket create $BUCKET 2>&1 | grep -qiE "created|already exists" || $W r2 bucket list | grep -q "$BUCKET" || { echo "could not create the bucket $BUCKET"; exit 1; }
  # put FILE NAME: store a file in the bucket as equal parts under NAME, with a manifest written last
  # (its presence means the object is complete). wrangler uploads at most 315 MB per object.
  put() { local file=$1 key=$2 sum bytes tmp n i
    if $W r2 object get "$BUCKET/$key/manifest.json" --remote --pipe >/dev/null 2>&1; then echo "$key is already uploaded"; return; fi
    sum=$(shasum -a 256 "$file" | cut -d' ' -f1); bytes=$(file_bytes "$file"); tmp=$(mktemp -d)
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
  # Optional sidecar. Retain the identity representation for ranges, older
  # clients, and an immediate rollback by disabling BROTLI_PACKS.
  put_pack() (
    local src=$1 dest=$2 digest scratch
    put "$src" "$dest"
    if [ "${BROTLI_PACKS:-0}" = 1 ]; then
      digest=$(shasum -a 256 "$src" | cut -d' ' -f1)
      scratch=$(mktemp)
      trap 'rm -f "$scratch"' EXIT
      node "$ROOT/tools/compress-pack.mjs" "$src" > "$scratch"
      put "$scratch" "$dest.$digest.br"
    fi
  )
  # The boot pack (tools/make-pack.mjs): what a start reads, fetched in one stream by the service worker.
  if [ "${COMPACT_PACK:-0}" = 1 ]; then put_pack "${IMAGE_FILE%.erofs}.compact.pack" "${name%.erofs}.compact.pack"; fi
  if [ "${SOLO_PACK:-0}" = 1 ]; then put_pack "${IMAGE_FILE%.erofs}.solo.pack" "${name%.erofs}.solo.pack"; fi
  [ -f "${IMAGE_FILE%.erofs}.fast.pack" ] && put_pack "${IMAGE_FILE%.erofs}.fast.pack" "${name%.erofs}.fast.pack"   # the fast page's own, smaller pack (make-pack.mjs --fast)
  [ -f "${IMAGE_FILE%.erofs}.more.pack" ] && put_pack "${IMAGE_FILE%.erofs}.more.pack" "${name%.erofs}.more.pack"
  if [ -f "${IMAGE_FILE%.erofs}.pack" ]; then
    put_pack "${IMAGE_FILE%.erofs}.pack" "${name%.erofs}.pack"
  else
    echo "NOTE: no boot pack beside the image; starts will be slower (node tools/make-pack.mjs)"
  fi
fi

$W deploy --var "COMPACT_PACK:${COMPACT_PACK:-0}" --var "SOLO_PACK:${SOLO_PACK:-0}" --var "BROTLI_PACKS:${BROTLI_PACKS:-0}" --var "IMAGE:$name" --var "START_BYTES:${START_BYTES:-$(file_bytes "${IMAGE_FILE%.erofs}.pack" 2>/dev/null || echo 330000000)}"
