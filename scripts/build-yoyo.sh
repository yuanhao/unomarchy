#!/usr/bin/env bash
# Build yoyo as a static aarch64 Linux (musl) binary: the kind of program
# unkernel's emulated CPU runs. Builds inside an arm64 Alpine container; on an
# Apple-silicon Mac the container runs natively. Uses Kiri (runkiri.com) when it
# is installed, started if needed; any other engine the `docker` command reaches
# works too. Set DOCKER_HOST to choose. Kiri starts with 2 CPUs: give it more in
# its Settings (or ~/.kiri/vm.json) or this build is slow.
#
#   scripts/build-yoyo.sh [REF]      REF: a yoyo-evolve branch or tag (default: main)
#
# Output: build/yoyo (stripped), build/yoyo.gz and build/yoyo.version.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REF="${1:-main}"
REPO="${YOYO_REPO_URL:-https://github.com/yologdev/yoyo-evolve.git}"
B="$ROOT/build"
mkdir -p "$B/cargo-registry" "$B/target"

KIRISOCK="$HOME/.kiri/run/docker.sock"
if [ -z "${DOCKER_HOST:-}" ] && [ -d /Applications/Kiri.app ]; then
    # As an app, not from this shell: an engine started from a shell stops when the shell does.
    [ -S "$KIRISOCK" ] || open -g -a Kiri
    for _ in $(seq 1 30); do [ -S "$KIRISOCK" ] && break; sleep 1; done
    [ -S "$KIRISOCK" ] && export DOCKER_HOST="unix://$KIRISOCK"
fi
docker info >/dev/null 2>&1 || { echo "✗ no container engine answers. Start Kiri (or Docker), or set DOCKER_HOST." >&2; exit 1; }
echo "→ container engine: $(docker info --format '{{.OperatingSystem}}')"

rm -rf "$B/src"
git clone -q --depth 1 --branch "$REF" "$REPO" "$B/src"
echo "→ building yoyo-evolve@$REF ($(git -C "$B/src" rev-parse --short HEAD)) for aarch64-linux-musl"

docker run --rm --platform linux/arm64 \
    -v "$B/src:/src" -v "$B/cargo-registry:/usr/local/cargo/registry" -v "$B/target:/target" \
    -e CARGO_TARGET_DIR=/target -w /src rust:alpine sh -ec '
        apk add --no-cache build-base cmake perl clang-dev linux-headers >/dev/null
        cargo build --release --locked
        strip -o /target/yoyo.stripped /target/release/yoyo'

cp "$B/target/yoyo.stripped" "$B/yoyo"
gzip -9 -k -f "$B/yoyo"   # served precompressed: 18 MB becomes 8 MB
git -C "$B/src" rev-parse HEAD > "$B/yoyo.version"
ls -la "$B/yoyo"
