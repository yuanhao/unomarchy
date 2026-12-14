"""Build the standalone Ladybird tokenizer trial with pinned, verified upstream sources."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
import os
from pathlib import Path
import shutil
import subprocess

here = Path(__file__).resolve().parent
lock = json.loads((here / "sources.json").read_text())
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("out", type=Path, help="Dedicated build directory outside the source tree")
parser.add_argument("--arm", action="store_true", help="Also build a Linux aarch64 comparison executable")
args = parser.parse_args()
out = args.out.resolve()
out.mkdir(parents=True, exist_ok=True)
manifest = out / "Libraries/LibWeb/HTML/Parser/Rust"
manifest.mkdir(parents=True, exist_ok=True)


def fetch(record):
    path, (dest, expected) = record
    local = out / dest
    local.parent.mkdir(exist_ok=True, parents=True)
    if not local.exists():
        url = f"https://raw.githubusercontent.com/LadybirdBrowser/ladybird/{lock['commit']}/{path}"
        subprocess.run(["curl", "--proto", "=https", "--retry", "2", "-fsSL", "--max-time", "90",
                        url, "-o", local], check=True)
    if sha256(local.read_bytes()).hexdigest() != expected:
        raise SystemExit(f"Unexpected digest for {path}")


with ThreadPoolExecutor(4) as pool:
    list(pool.map(fetch, lock["files"].items()))
# Keep the release's actual table generators. Omit only the C++ FFI header step.
source = (out / "build.rs").read_text()
source = source[:source.index("    let ffi_out_dir")] + source[source.index("    let tag_names_header"):]
(out / "tables.rs").write_text(source)
shutil.copyfile(here / "main.rs", out / "main.rs")
subprocess.run([os.environ.get("HOST_RUSTC", "rustc"), "--edition=2024", "-Adead_code",
                "tables.rs", "-o", "tables"], cwd=out, check=True)


def build(width, target, flags, name):
    env = dict(os.environ, OUT_DIR=str(out), CARGO_MANIFEST_DIR=str(manifest),
               CARGO_CFG_TARGET_POINTER_WIDTH=str(width))
    subprocess.run([out / "tables"], cwd=out, env=env, stdout=subprocess.DEVNULL, check=True)
    subprocess.run([os.environ.get("RUSTC", "rustc"), "--edition=2024", "--cfg", "test",
                    "--target", target, "-C", "strip=symbols", "-O", *flags, "main.rs", "-o", name],
                   cwd=out, env=env, check=True)


build(32, "wasm32-unknown-unknown", ["--crate-type=cdylib"], "tokenizer.wasm")
if args.arm:
    (out / "inputs").mkdir(exist_ok=True)
    build(64, "aarch64-unknown-linux-musl", ["-C", "linker=rust-lld"], "inputs/tokenizer")

# Embed the trial so it can also run from file:// without a server or a relay.
import base64
import html
notices = sorted({line.strip().lstrip("* ") for _, (dest, _) in lock["files"].items()
                  for line in (out / dest).read_text().splitlines()[:12] if "Copyright (c)" in line})
license_text = "\n".join(notices) + "\n\n" + (out / "LICENSE").read_text()
demo = (here / "demo.html").read_text().replace("@@LICENSE@@", html.escape(license_text))
(out / "tokenizer-demo.html").write_text(demo.replace(
    "@@WASM@@", base64.b64encode((out / "tokenizer.wasm").read_bytes()).decode()))
