#!/bin/bash
# Checks that the tree is ready to release, and with --publish releases it.
#   bash scripts/release.sh             # checks only; changes nothing
#   bash scripts/release.sh --publish   # checks, deploy, live check, tag, GitHub Release
# IMAGE_FILE=other.erofs picks the image to test and deploy (default arch.erofs); WITH_IMAGE=1 also
# uploads it. SITE=https://... is the deployed site the live check opens. See docs/releases.md.
set -euo pipefail
cd "$(dirname "$0")/.."
PUBLISH=""; [ "${1:-}" = "--publish" ] && PUBLISH=1
SITE="${SITE:-https://unomarchy.com}"
WITH_LEARN="${WITH_LEARN:-0}"  # 1 explicitly includes the separate Learn Worker
IMAGE_FILE="${IMAGE_FILE:-arch.erofs}"
stop() { echo "release: $*" >&2; exit 1; }
ok() { echo "  ok  $*"; }

V=$(sed -n 's/^export const VERSION = "\(.*\)";$/\1/p' site/version.mjs)
[[ "$V" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || stop "site/version.mjs holds no version like 0.1.0"
echo "unomarchy v$V"

P=$(node -p 'require("./package.json").version')
[ "$P" = "$V" ] || stop "package.json says $P, site/version.mjs says $V"
TOP=$(grep -m1 '^## v' CHANGELOG.md || true)
[[ "$TOP" =~ ^"## v$V · "[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || stop "CHANGELOG.md's top entry is '$TOP', expected '## v$V · YYYY-MM-DD'"
ok "site/version.mjs, package.json and CHANGELOG.md agree"

git fetch -q origin --tags
git rev-parse -q --verify "refs/tags/v$V" >/dev/null && stop "the tag v$V already exists"
ok "v$V is not tagged yet"

if [ -n "$(git status --porcelain)" ]; then
  [ -n "$PUBLISH" ] && stop "there are uncommitted changes"; echo "  !!  uncommitted changes (--publish would stop here)"
elif [ "$(git rev-parse HEAD)" != "$(git rev-parse origin/main)" ]; then
  [ -n "$PUBLISH" ] && stop "HEAD is not origin/main; a release is made from main, up to date"; echo "  !!  HEAD is not origin/main (--publish would stop here)"
else ok "clean, and HEAD is origin/main"; fi

# Nothing that should not be public: keys, tokens, private keys, a home folder's path. The PostHog
# key in posthog.mjs is a public client key and is the one exception.
LEAK=$(git grep -n -I -E '(sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|xox[bap]-[A-Za-z0-9-]{10,}|BEGIN [A-Z ]*PRIVATE KEY|AIza[0-9A-Za-z_-]{30,}|/Users/[A-Za-z]|phc_[A-Za-z0-9]{20,})' -- . ':!scripts/release.sh' | grep -vE '^site/posthog\.mjs:[0-9]+:export const KEY = "phc_[A-Za-z0-9]{20,}", HOST = "https://us\.i\.posthog\.com/i/v0/e/";$' || true)
[ -z "$LEAK" ] || { echo "$LEAK" | cut -c1-160 >&2; stop "the lines above look like a key, a token or a private path"; }
ok "no key, token or private path in the tracked files"

npm run learn:check || stop "the course or generated Learn pages failed validation"
if [ "$WITH_LEARN" = 1 ]; then
  [ "${SITE%/}" = https://unomarchy.com ] || stop "Learn uses the production course origin"
  npm run learn:home
  node --test test/learn-preview.test.mjs
  node test/learn-brand-browser.test.mjs
  node test/learn-browser.test.mjs
elif [ -n "$PUBLISH" ] && [ "${SITE%/}" = https://unomarchy.com ]; then
  # A primary-only publish must leave the live homepage usable.
  node deploy/learn/check-home.mjs || stop "Verify Learn first. Use WITH_LEARN=1 for an approved two-site release."
fi
node --test test/relay.test.mjs >/dev/null 2>&1 || stop "test/relay.test.mjs fails"
ok "the relay's tests pass"
if [ -f "$IMAGE_FILE" ]; then
  IMG="$IMAGE_FILE" node test/fast.test.mjs > /tmp/unomarchy-release-fast.log 2>&1 || { tail -15 /tmp/unomarchy-release-fast.log >&2; stop "test/fast.test.mjs fails (log: /tmp/unomarchy-release-fast.log)"; }
  ok "the machine's end-to-end test passes ($IMAGE_FILE)"
else
  [ -n "$PUBLISH" ] && stop "no image at $IMAGE_FILE, so the machine's test cannot run (IMAGE_FILE=...)"
  echo "  !!  no image at $IMAGE_FILE: the machine's test did not run (--publish would stop here)"
fi

if [ -z "$PUBLISH" ]; then echo "Checks done. No deployment, tag or release."; exit 0; fi

echo "Deploying..."
if [ "${WITH_IMAGE:-0}" = 1 ]; then
  IMAGE_FILE="../$IMAGE_FILE" bash deploy/deploy.sh
else
  # Page-only releases must keep the system the live desktop already uses.
  current=$(curl -fsS --max-time 20 "${SITE%/}/config.js" |
    sed -n 's/.*window\.UNOMARCHY_IMAGE="\([a-zA-Z0-9._-]*\.erofs\)".*/\1/p') || stop "could not read the live image name"
  [ -n "$current" ] || stop "missing live image name in config.js"
  EXPECTED_IMAGE="$current" SKIP_IMAGE=1 IMAGE_FILE="../$IMAGE_FILE" bash deploy/deploy.sh
fi
node tools/live-check.mjs "$SITE" "$V" || stop "deployed, but the live check failed: no tag was made"

# Publish the homepage only after its primary targets are live, and before
# announcing a release. Failures here leave the new version untagged.
if [ "$WITH_LEARN" = 1 ]; then
  node deploy/learn/build.mjs --live
  node test/learn-brand-browser.test.mjs --live
  npx --yes wrangler deploy --config deploy/learn/wrangler.jsonc --dry-run
  npx --yes wrangler deploy --config deploy/learn/wrangler.jsonc
  node deploy/learn/check-home.mjs
fi

# The notes: this version's entry in CHANGELOG.md, without its heading.
NOTES=$(awk -v h="## v$V " 'index($0, h) == 1 { on = 1; next } on && /^## v/ { exit } on' CHANGELOG.md)
git tag -a "v$V" -m "unomarchy v$V"
git push -q origin "v$V"
gh release create "v$V" --title "v$V" --notes "$NOTES"
echo "Released v$V."
