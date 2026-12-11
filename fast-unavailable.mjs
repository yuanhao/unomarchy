// Omarchy menu rows that cannot do anything on this page, each with the reason shown under the row (kept under 27 characters: the card is narrow).
// A key covers the row and everything below it. Found by running every row (private notes, 2026-12-11).
const HYPR = "Hyprland does not run here", HW = "No such hardware here", SYSD = "Needs systemd services";
const SOON = "Not built here yet";
export const UNAVAILABLE = {
  "system.suspend": "Nothing to suspend in a tab",
  "system.lock": SOON, "system.screensaver": SOON, "trigger.toggle.idle-lock-on": SOON, "trigger.toggle.idle-lock-off": SOON, "trigger.toggle.screensaver-off": SOON, "trigger.toggle.screensaver-on": SOON,
  "trigger.toggle.nightlight-on": SOON, "trigger.toggle.nightlight-off": SOON,
  "trigger.capture": SOON, "trigger.share": "Needs LocalSend", "trigger.tests": SOON,
  "appearance.top-bar.indicators.clock": SOON, "appearance.top-bar.position": "The bar stays at the top here", "appearance.dock.position.left": "The dock stays at the bottom", "appearance.dock.position.right": "The dock stays at the bottom", "appearance.branding": SOON,
  "setup.config.hyprland": HYPR, "setup.config.hyprsunset": HYPR, "setup.keyboard.keybindings": HYPR, "setup.input": HYPR, "update.config.hyprland": HYPR, "update.config.hyprsunset": HYPR, "update.process.hyprsunset": HYPR,
  "setup.keyboard.input-methods": SOON, "setup.plugin": "For Omarchy's own shell", "setup.default.dictation": "No microphone here",
  "setup.security.fido2": HW, "setup.security.passwordless-login": "No login screen here", "setup.security.sshd": "No incoming connections", "remove.security.sshd": "No incoming connections",
  "setup.security.sudoless-docker": "Docker does not run here", "install.development.docker-dbs": "Docker does not run here",
  "setup.network.dns": "Handled by the page", "setup.network.hostname": SYSD, "setup.region.timezone": SYSD, "update.time": "Uses your browser's clock",
  "update.firmware": "No firmware here", "update.password": "No encrypted drive here", "update.hardware": HW,
  "install.gaming": "Needs a real graphics card", "install.aur": "Needs the AUR helper", "install.development": "Needs mise (not included)",
  "install.service.tailscale": SYSD, "install.service.nordvpn": SYSD, "install.service.once": SYSD,
};
export const unavailable = (id) => { for (let k = String(id || ""); k; k = k.includes(".") ? k.slice(0, k.lastIndexOf(".")) : "") if (UNAVAILABLE[k]) return UNAVAILABLE[k]; return ""; };
