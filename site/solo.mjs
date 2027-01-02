import { openLinuxSession } from "./linux-session.mjs";
import { phoneScale } from "./touch-keys.mjs";
import { soloDistro } from "./boot-pack.mjs";

// A Foot surface maps before its child is running. Each child sets the
// Wayland title when it reaches the first prompt so typing can start then.
const pythonGreeting = `print('\\x1b]2;Ready\\x07Python', __import__('sys').version.split()[0])
`;
const programs = {
  terminal: ["/usr/bin/bash", "--noprofile", "--norc", "-i"],
  vim: ["/usr/bin/vim", "-Nu", "NONE", "-i", "NONE", "-n", "-c", "set title titlestring=Ready", "notes.md"],
  python: ["/usr/bin/python", "-i", "-c", pythonGreeting]
};

export async function startSolo({app,container,clipboard=true,onExit,onStatus}) {
  if (!Object.hasOwn(programs,app)) throw Error("Unknown Linux app");
  return openLinuxSession({
    container, clipboard, onExit, onStatus, argv:programs[app], scale:phoneScale(),
    distro:await soloDistro(window.UNOMARCHY_IMAGE || "arch.erofs")
  });
}
