// One terminal window and a disposable copy-on-write Arch filesystem. No
// desktop startup, persistent disk, network backend or command from the URL.
import { createKernel } from "/vendor/unkernel/web.mjs";
import { createStreamLink, createWland } from "/vendor/wland/client.mjs";

// Browser Linux Session v1. The host chooses the runtime image, a fixed
// program and any trusted setup. There are no URL or lesson parsers here.
export const sessionVersion = 1;

// Positional arguments go directly to Foot. No command construction from
// user input. Skip the desktop shell profile and its welcome programs.
const launch = `set -e
cd /home/user
export XDG_RUNTIME_DIR=/tmp/wayland LANG=C.UTF-8 PYTHON_BASIC_REPL=1
export PS1='\\[\\e]2;Ready\\a\\]\\w $ '
mkdir -m 700 -p "$XDG_RUNTIME_DIR"
exec /usr/lib/kw/bin/wland /usr/bin/foot -c /dev/null -f "JetBrainsMono Nerd Font:size=12" -o main.pad=14x12 -o colors-dark.foreground=c0caf5 -o colors-dark.background=1a1b26 -F "$@"`;

// An observer or window cleanup may throw or return a rejected promise.
// Keep those errors separate from the guest exit code and startup failures.
async function cleanup(action) {
  try { await action(); }
  catch (error) { console.error("Linux session cleanup failed", error); }
}

export async function openLinuxSession({
  container, distro, argv, scale, prepare, hold = false, clipboard = false,
  onStatus = () => {}, onExit = () => {}
}) {
  if (!container || !Array.isArray(argv) || !argv.length || !argv.every(a=>typeof a==="string"))
    throw TypeError("Expected a container and a program argument list.");
  const program = argv.slice();
  const started = performance.now();
  await onStatus("Starting Linux…");
  const vm = await createKernel({
    worker: true, shm: true, memoryMiB: 512, cpus: 2,
    distro, signal: AbortSignal.timeout(90000)
  });
  let wl, timer;
  try {
    if (prepare) await prepare(vm);
    await onStatus("Opening the window…");
    const ready = Promise.withResolvers();
    const focus = () => wl.windows()[0]?.raise();
    wl = await createWland({
      container, scale,
      link: createStreamLink(vm.vsock.listen(1023)),
      decorations: "server", shortcuts: false, dnd: false,
      clipboard: clipboard && window.self === window.top,
      buffers: {
        open: handle => vm.shm.openId(handle.id),
        view: (file, offset, length) => file.inPlace ? file.views(offset, length) : null,
        read: async (file, offset, destination) => destination.set(await file.read(offset, destination.length)),
        close: file => void file.close()
      },
      onWindowsChange() {
        if (wl?.windows()[0]?.title === "Ready") ready.resolve();
      }
    });
    timer = setTimeout(() => ready.reject(Error("The Linux window took too long to open.")), 90000);
    const command = vm.exec("/usr/bin/bash", ["-c", launch, "solo", ...program]);
    const ended = command.then(result => result.exitCode, () => 1);
    await Promise.race([
      ready.promise,
      ended.then(() => { throw Error("Linux could not open this app."); })
    ]);
    focus();
    // A trusted client may retain the file system to inspect the result.
    ended.then(code => {
      void cleanup(() => wl.dispose());
      void cleanup(() => onExit(code));
      if (!hold) void cleanup(() => vm.stop());
    });
    return { vm, focus, ended, readyMs: Math.round(performance.now()-started) };
  } catch (error) {
    await Promise.all([cleanup(() => wl?.dispose()), cleanup(() => vm.stop())]);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
