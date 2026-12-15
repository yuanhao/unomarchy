// Fixed desktop assets only. Preserve null for missing or empty files.
export function decodeBytes(text) {
  if (typeof Uint8Array.fromBase64 === "function") return Uint8Array.fromBase64(text);
  const raw = atob(text), bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export async function readFonts(vm, paths) {
  const result = {};
  // Keep the number of concurrent large reads bounded even if the font list grows.
  for (let i = 0; i < paths.length; i += 2) {
    await Promise.all(paths.slice(i, i + 2).map(async path => {
      const r = await vm.exec("/usr/bin/cat", ["--", path], {
        encoding: "buffer", maxBuffer: 32 * 1048576, signal: AbortSignal.timeout(120000)
      });
      result[path] = r.exitCode === 0 && r.stdout.length ? r.stdout : null;
    }));
  }
  return result;
}

export async function readWallpaper(vm) {
  const r = await vm.exec("bash", ["-ec", `f=$(readlink -f ~/.local/state/omarchy/current/background)
test -f "$f" && test "$(stat -c %s -- "$f")" -lt 30000000 && exec cat -- "$f"`],
    { encoding: "buffer", maxBuffer: 30000000, signal: AbortSignal.timeout(120000) });
  return r.exitCode === 0 && r.stdout.length && r.stdout.length < 30000000 ? r.stdout : null;
}

// A slow read can overlap another request. Retain one trailing refresh so the
// newest theme wins without issuing simultaneous guest commands.
export function coalesce(refresh) {
  let running, again;
  return () => {
    if (running) { again = true; return running; }
    running = Promise.resolve().then(async () => {
      try {
        do { again = false; await refresh(); } while (again);
      } finally { running = undefined; }
    });
    return running;
  };
}
