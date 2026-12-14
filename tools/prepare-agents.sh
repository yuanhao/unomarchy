#!/usr/bin/env bash
# Produce a fresh directory of pinned Linux executables. No install or postinstall.
set -euo pipefail
out=${1:?Supply a new output directory outside the checkout}
mkdir -m 700 -- "$out"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
extract() {
  local name=$1 url=$2 sha=$3 member=$4
  echo "Preparing $name"
  curl -fsSL --retry 2 --proto '=https' "$url" -o "$tmp/archive"
  echo "$sha  $tmp/archive" | shasum -a 256 -c -
  tar -xOf "$tmp/archive" "$member" > "$out/$name"
  test -s "$out/$name"
}
extract codex https://registry.npmjs.org/@openai/codex/-/codex-0.177.4-linux-arm64.tgz \
  bdc7e9f5645badfaac5af26f147e7c885bab95e98662c4d4d49fccffb0f90b1c package/vendor/aarch64-unknown-linux-musl/bin/codex
extract claude https://registry.npmjs.org/@anthropic-ai/claude-code-linux-arm64/-/claude-code-linux-arm64-2.1.346.tgz \
  0cb3958f0d874cf075b17cad85ce272b6dae5b8c6a94035b86c7e3c3a69bbe62 package/claude
extract opencode https://registry.npmjs.org/opencode-linux-arm64/-/opencode-linux-arm64-1.19.6.tgz \
  a5931cbf47a2ddd72b966e2e46b7752902026f54d088736337a524ee198232e3 package/bin/opencode
extract pi https://pkgs.omarchy.org/stable/aarch64/pi-coding-agent-1.8.0-2-aarch64.pkg.tar.zst \
  f3fbbf87afd457bf59e7b400b484863388cd9b532b949ac07afc72198f10984e usr/lib/pi-coding-agent/pi
