#!/usr/bin/env bash
# Read upstream without changing the project's remotes, lockfile or worktree.
set -euo pipefail
cd "$(dirname "$0")/.."
pin=$(node -e 'const p=require("./package.json").dependencies.unkernel.match(/-([0-9a-f]{7,40})$/); if (!p) throw Error("Resolve the unkernel revision manually"); console.log(p[1]);')
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
repo="$work/upstream.git"
if [[ $# -gt 0 ]]; then
  git clone --quiet --bare --shared -- "$1" "$repo"
else
  git init --quiet --bare "$repo"
fi
git -C "$repo" fetch --no-tags https://github.com/pithings/unkernel.git main
head=$(git -C "$repo" rev-parse FETCH_HEAD)
base=$(git -C "$repo" rev-parse --verify "$pin^{commit}")
git -C "$repo" merge-base --is-ancestor "$base" "$head" || { echo "Histories diverged. Inspect manually." >&2; exit 1; }
echo "Review https://github.com/pithings/unkernel/compare/$base...$head"
git -C "$repo" log --format='%h %cs %s' "$base..$head"
echo "Changes to execution and WASI"
git -C "$repo" diff --stat "$base" "$head" -- src/emu src/a64/jit 'js/core/wasi*' guest/src/kwwasi.c test/kwemu-jit-host.mjs
