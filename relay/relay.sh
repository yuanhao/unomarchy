#!/bin/sh
# unomarchy relay: lets the machine in your browser tab reach the internet through this computer.
#
#   curl -fsSL https://unomarchy.com/relay.sh | sh
#   curl -fsSL https://unomarchy.com/relay.sh | sh -s -- --lan     (options go after --)
#
# What this script does, in order:
#   1. Looks for Node.js 20 or newer. If there is none, downloads the official build from nodejs.org
#      into ~/.cache/unomarchy-relay (checked against nodejs.org's own checksums). Nothing is installed
#      system-wide and nothing needs sudo.
#   2. Downloads the relay program (one file, readable: https://unomarchy.com/relay.mjs; its source is
#      relay/relay.mjs in https://github.com/yuanhao/unomarchy).
#   3. Runs it. It listens on this computer only and stops when you press Ctrl+C.
# To remove every trace: rm -rf ~/.cache/unomarchy-relay
set -eu
SITE="${UNOMARCHY_SITE:-https://unomarchy.com}"
DIR="${XDG_CACHE_HOME:-$HOME/.cache}/unomarchy-relay"
mkdir -p "$DIR"

recent() { "$1" -e 'process.exit(+process.versions.node.split(".")[0] >= 20 ? 0 : 1)' 2>/dev/null; }
NODE=""
if command -v node >/dev/null 2>&1 && recent node; then NODE=node
elif [ -x "$DIR/node/bin/node" ] && recent "$DIR/node/bin/node"; then NODE="$DIR/node/bin/node"
else
  case "$(uname -s)" in Darwin) os=darwin ;; Linux) os=linux ;; *) echo "This script runs on macOS and Linux. On Windows: install Node.js, download $SITE/relay.mjs and run: node relay.mjs" >&2; exit 1 ;; esac
  case "$(uname -m)" in arm64|aarch64) arch=arm64 ;; x86_64|amd64) arch=x64 ;; *) echo "No Node.js build for $(uname -m): install Node.js 20 or newer and run this again." >&2; exit 1 ;; esac
  base=https://nodejs.org/dist/latest-v24.x
  echo "No Node.js found: getting the official build from nodejs.org (about 45 MB, kept in $DIR)..."
  curl -fsSL "$base/SHASUMS256.txt" -o "$DIR/sums.txt"
  file=$(grep -o "node-v[0-9.]*-$os-$arch\.tar\.gz" "$DIR/sums.txt" | head -1)
  [ -n "$file" ] || { echo "nodejs.org lists no build for $os-$arch" >&2; exit 1; }
  curl -fL --progress-bar "$base/$file" -o "$DIR/$file"
  want=$(grep " $file\$" "$DIR/sums.txt" | cut -d' ' -f1)
  got=$( (shasum -a 256 "$DIR/$file" 2>/dev/null || sha256sum "$DIR/$file") | cut -d' ' -f1)
  [ "$want" = "$got" ] || { echo "The download does not match nodejs.org's checksum: stopping." >&2; rm -f "$DIR/$file"; exit 1; }
  rm -rf "$DIR/node"; mkdir -p "$DIR/node"; tar -xzf "$DIR/$file" -C "$DIR/node" --strip-components=1; rm -f "$DIR/$file" "$DIR/sums.txt"
  NODE="$DIR/node/bin/node"
fi

curl -fsSL "$SITE/relay.mjs" -o "$DIR/relay.mjs"
exec "$NODE" "$DIR/relay.mjs" "$@"
