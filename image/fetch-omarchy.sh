#!/bin/bash
# Fetches Omarchy at the commit the desktop image was built and tested with, into vendor/omarchy.
#   bash image/fetch-omarchy.sh            # the pinned commit
#   bash image/fetch-omarchy.sh <commit>   # another one (then rebuild the image and rerun the tests)
# Omarchy is not copied into this repo: it is a separate project (basecamp/omarchy, MIT).
set -euo pipefail
OMARCHY_REPO=https://github.com/basecamp/omarchy.git
OMARCHY_COMMIT=48acf783dd4a13826cefbd115aec5f929a057131   # branch quattro, 2026-12-07
commit="${1:-$OMARCHY_COMMIT}"
dir="$(cd "$(dirname "$0")/.." && pwd)/vendor/omarchy"
if [ -d "$dir/.git" ] && [ "$(git -C "$dir" rev-parse HEAD)" = "$commit" ]; then
    echo "omarchy is already at $commit"
    exit 0
fi
mkdir -p "$dir"
git -C "$dir" init -q
git -C "$dir" remote remove origin 2>/dev/null || true
git -C "$dir" remote add origin "$OMARCHY_REPO"
git -C "$dir" fetch -q --depth 1 origin "$commit"
git -C "$dir" checkout -q --detach FETCH_HEAD
echo "omarchy at $(git -C "$dir" rev-parse HEAD)"
