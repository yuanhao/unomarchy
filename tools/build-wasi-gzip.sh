#!/usr/bin/env bash
# Argument one is the verified zlib 1.4 source tree.
set -eu
src=$(cd "$1" && pwd)
mkdir -p "$2"
for target in wasm32-wasi aarch64-linux-musl; do
  "${ZIG:-zig}" cc -target "$target" -static -O3 -s -I"$src" \
    "$(dirname "$0")/wasi-gzip.c" "$src"/{adler32,crc32,deflate,trees,zutil,inflate,inffast,inftrees}.c \
    -o "$2/gzip-$target"
done
