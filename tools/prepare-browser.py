"""Pack the guest's pinned ARM64 packages for the offline browser benchmark."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile

packages = json.loads(Path(__file__).with_name("browser-packages.json").read_text())
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("browser", choices=packages)
parser.add_argument("directory", type=Path, help="New directory for the read-only VM mount")
parser.add_argument("--cache", type=Path, help="Use already downloaded packages by filename")
args = parser.parse_args()
args.directory.mkdir(parents=True, exist_ok=False)
with tempfile.TemporaryDirectory(dir=args.directory) as tmp:
    root = Path(tmp) / "root"
    root.mkdir()
    for url, expected in packages[args.browser].items():
        archive = (args.cache or Path(tmp)) / url.rsplit("/", 1)[1]
        if not args.cache:
            subprocess.run(["curl", "--proto", "=https", "-fsSL", "--retry", "2",
                            "--max-time", "180", url, "-o", archive], check=True)
        with archive.open("rb") as stream:
            digest = hashlib.sha256()
            for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                digest.update(chunk)
        if digest.hexdigest() != expected:
            raise SystemExit(f"Package checksum mismatch for {archive.name}")
        subprocess.run(["bsdtar", "-xf", archive, "-C", root, "--exclude", ".*",
                        "--exclude", "usr/share/locale", "--exclude", "usr/share/doc"], check=True)
    payload = Path(tmp) / "payload.tar"
    subprocess.run(["bsdtar", "--no-mac-metadata", "-cf", payload, "-C", root, "."],
                   check=True, env=dict(os.environ, COPYFILE_DISABLE="1"))
    payload.rename(args.directory / payload.name)
