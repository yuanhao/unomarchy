// One terminal window and a disposable copy-on-write Arch filesystem. No
// desktop startup, persistent disk, network backend or command from the URL.
import { createKernel } from "/vendor/unkernel/web.mjs";
import { createStreamLink, createWland } from "/vendor/wland/client.mjs";
import { soloDistro } from "./boot-pack.mjs";
import { phoneScale } from "./touch-keys.mjs";

// A Foot surface maps before its child is running. Each child sets the
// Wayland title when it reaches the first prompt so typing can start then.
const pythonGreeting = `print('\\x1b]2;Ready\\x07Python', __import__('sys').version.split()[0])
`;
const pythonLesson = `def check(value):
    with open('/tmp/lesson-answer', 'w') as answer:
        answer.write('pass' if value == 42 else 'retry')
    print(value)
`;
const programs = {
  terminal: ["/usr/bin/bash", "--noprofile", "--norc", "-i"],
  vim: ["/usr/bin/vim", "-Nu", "NONE", "-i", "NONE", "-n", "-c", "set title titlestring=Ready", "notes.md"],
  python: ["/usr/bin/python", "-i", "-c", pythonGreeting]
};

// Positional arguments go directly to Foot. No command construction from
// user input. Skip the desktop shell profile and its welcome programs.
const launch = `set -e
cd /home/user
export XDG_RUNTIME_DIR=/tmp/wayland LANG=C.UTF-8 PYTHON_BASIC_REPL=1
export PS1='\\[\\e]2;Ready\\a\\]\\w $ '
mkdir -m 700 -p "$XDG_RUNTIME_DIR"
exec /usr/lib/kw/bin/wland /usr/bin/foot -c /dev/null -f "JetBrainsMono Nerd Font:size=12" -o main.pad=14x12 -o colors-dark.foreground=c0caf5 -o colors-dark.background=1a1b26 -F "$@"`;

export async function startSolo({ app, exercise = false, clipboard = true, container, onStatus = () => {}, onExit = () => {} }) {
  if (!Object.hasOwn(programs, app)) throw Error("Unknown Linux app");
  const image = window.UNOMARCHY_IMAGE || "arch.erofs";
  onStatus("Starting Linux…");
  const vm = await createKernel({
    worker: true, shm: true, memoryMiB: 512, cpus: 2,
    distro: await soloDistro(image), signal: AbortSignal.timeout(90000)
  });
  let wl, timer;
  try {
    onStatus("Opening the window…");
    const ready = Promise.withResolvers();
    const focus = () => wl.windows()[0]?.raise();
    wl = await createWland({
      container, scale: phoneScale(),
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
    const argv = programs[app].slice();
    if (exercise && app === "python") argv[3] = pythonLesson + pythonGreeting;
    const command = vm.exec("/usr/bin/bash", ["-c", launch, "solo", ...argv]);
    const ended = command.then(result => result.exitCode, () => 1);
    await Promise.race([
      ready.promise,
      ended.then(() => { throw Error("Linux could not open this app."); })
    ]);
    focus();
    // Lessons can check files even after the student quits the program.
    ended.then(code => {
      wl.dispose();
      onExit(code);
      if (!exercise) void vm.stop().catch(() => {});
    });
    return { vm, focus, readyMs: Math.round(performance.now()) };
  } catch (error) {
    wl?.dispose();
    await vm.stop();
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
