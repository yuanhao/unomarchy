# The fast page, in detail

Moved here from the README on 2026-12-12, unchanged except for the two notes marked "Updated".

The site opens on `fast.html` (the page that runs Hyprland itself is `/index.html`). It starts the same image without Hyprland and without Omarchy's shell. The page places the
windows itself (`fast-wm.mjs`, on [wland](https://www.npmjs.com/package/wland), a Wayland compositor for
web pages by unkernel's author) and draws the bar, Omarchy's menu (`fast-menu.mjs`), the app grid
(`fast-apps.mjs`) and the theme picker (`fast-picker.mjs`). The programs are the real ones.

- Omarchy's own, unchanged and read from the image at start: the menu's model and search code
  (`MenuModel.js`, `AppSearch.js`), the menu definitions, the key bindings (`default/hypr/bindings`), the
  theme's colours, fonts and wallpaper, and every `omarchy-*` script the menu and the bindings run.
- The page's: the window manager, the drawing of the bar, menu, grid and picker, and two stand-ins the
  scripts talk to: `omarchy-shell` and `hyprctl` (`guest-fast.sh`), both answered by the page.
- Windows: sizes and positions, the resize keys, dragging a border, SUPER + right button (resize) and
  SUPER + left button (move) give what Hyprland gives in this image, measured side by side
  (`docs/measurements.md`). Animations use Omarchy's own durations and curves, and Appearance >
  Animations turns them off and on.
- Bluetooth (SUPER+CTRL+B, `fast-bt.mjs`): unkernel gives the machine a real adapter whose radio is the
  browser's Web Bluetooth, so BlueZ in the machine reaches the Low Energy devices you pick in the
  browser's chooser. Chromium-based browsers only; no audio devices; the image needs `bluez`
  (`build-arch.sh` installs it).
- The bar's panels (`fast-panels.mjs`) are Omarchy's, redrawn: audio, network, display, the calendar, the
  world clock, the weather and the agents panel open under their bar icon with Omarchy's sizes, text and
  glyphs, and run Omarchy's own panel models (`panels/*/Model.js`) and scripts (`omarchy-network-status`,
  `omarchy-dns`, `omarchy-display-text-size`, `omarchy-agent-account-add`). Each was compared with a
  screenshot of the real panel at 1440x900 and sits within a few pixels of it.
- What Omarchy's rows call but is not in the machine is answered by the page through stand-ins (`guest-fast.sh`): the
  screenshot (`omasnap`: wallpaper and windows, to `~/Pictures` and the clipboard), the colour picker (`hyprpicker`: the
  browser's eyedropper), the screen recorder (the browser's), the night light (`hyprsunset`: a warm filter), the timezone
  (`timedatectl`: the machine starts in the browser's zone) and `omarchy-bar`/`omarchy-dock` settings, applied at once.
- The lock screen and screensaver are the page's (`fast-lock.mjs`): the lock follows Omarchy's layout and checks the
  machine's password; the screensaver draws Omarchy's logo with the page's own effects, because Omarchy's program needs a
  layer shell. Both come up on idle as `shell.json` says (`?idle=0` turns that off).
- The bar sits on any edge and the dock on the bottom or a side (`omarchy-bar position`, `omarchy-dock position`).
- Other add-ons fetched on first use: `capture` (tesseract and zbar, for Capture > Text and QR Code) and `mise` (for
  Install > Development).
- `ffmpeg` is an add-on fetched on first use (`tools/make-addon.sh ffmpeg` builds `addon-ffmpeg.txz` in 20 MB parts from
  `tools/ffmpeg.urls`; 30 MB). Refresh the list with `pacman -Sp ffmpeg` in the machine after an image rebuild.
- Menu rows that cannot work in a tab (`fast-unavailable.mjs`) stay listed but are dim, with a short
  reason: no such hardware, no systemd, no Hyprland, or not built on this page yet. Remove a row's
  key from that file when its feature lands.
- Also drawn by the page (`fast-extra.mjs`, `fast.mjs`): emojis (Omarchy's list, search and the machine's
  emoji font), the clipboard card, the dock (pinned apps from `shell.json`, Omarchy's "first-app"
  visibility and right-click menu), notification cards (glyph, image, actions, sticky, do not disturb,
  history), the clock's formats, the tray (a StatusNotifierWatcher in the machine, icons in the bar),
  the update mark and the passwordless-sudo mark. The update mark's check is off unless the page is opened with `?updates=1`:
  it downloads the package lists and competes with whatever is starting.
- **A browser kept warm.** Once the desktop has settled, a Chromium without a window is started and stays (about
  150 MB of the machine's memory): the first browser window then takes about 4 s where it took 7 to 8, later ones
  about 2. `?warm=0` turns it off. A content blocker was tried and left out: it made the first start 7 s slower and
  the pages measured no lighter (`docs/measurements.md`).
- `?vk=1` turns on Vulkan for the machine's programs, drawn by the browser's WebGPU (OpenGL is always on). With it a
  small language model ran on the GPU at 13 to 17 tokens a second against 4 to 5 on the processor (`docs/measurements.md`).
- **A page can be handed to your own browser.** A site that is heavy on an emulated processor opens at full speed in a tab
  of the browser this desktop runs in: in Chromium, right click > "Open in my own browser" (a page or a link), or
  Alt+Shift+O; `unomarchy-open ADDRESS` in a terminal; or the app "My Own Browser", which can also be made the default
  browser (`xdg-settings set default-web-browser unomarchy-own-browser.desktop`). If the browser holds the new tab back
  as a pop-up, the address is offered as a link.
- **The machine is kept between visits.** Its disk is stored in this browser (unkernel's data disk, in OPFS), so the
  home folder, installed software, `/etc` and the downloaded add-ons are there at the next visit, and `/` has 4 GB instead
  of the 1 GB of a machine in memory. Nothing leaves the browser. A second tab, or a browser that gives no storage, gets
  a machine in memory and says so. `?keep=0` requests a temporary machine. The `?wipe=1` option asks for confirmation
  before deleting the stored disk. You can also use `unomarchy-reset` or System > Reset This Machine. A start that fails or takes too long with a stored
  machine offers a visit without it, or its deletion. Under a new image only the home folder is carried over: what
  was changed in the old system is dropped, with one extra start. The browser may still evict it when short of space. When the browser has no room left for the
  disk, the machine stops taking changes: the page says so, runs the next visit in memory, and tries the disk again
  after that (a private window's limit is a fraction of the computer's memory, about 1 GB, while Chromium reports 10 GiB free
  whatever the truth; a normal profile took 2.7 GB in a test without an error).
- Omarchy's quick toggles sit unseen left of the clock and show under the pointer: Screen Recording (the
  browser's capture of this tab, saved as a download), Reminder (Omarchy's prompt and `omarchy-reminder`;
  `guest-fast.sh` stands in for the systemd user timers it needs), Night Light (a warm tint over the page),
  Silence Notifications, and Stay Awake (the browser's wake lock). `unomarchy-tray-test` in a terminal
  puts a test icon in the tray; the chevron opens "Tray icons", where an icon is pinned to the bar or hidden. A right click on an icon
  shows the app's own menu (its dbusmenu, read by `unomarchy-tray-menu` and drawn by the page).
- The red passwordless-sudo mark really switches it off. The image's account has no password, so the page
  asks for one (twice), sets it, removes Omarchy's grant with `omarchy-sudo-passwordless --disable` and the
  image's own rule, and keeps only the exact root commands the page still runs. It lasts until the page is
  reloaded: the system disk is fresh on every visit.
- Where it differs from Omarchy: the weather's place comes from the visitor's address (`/geo`), which
  also works while the machine is offline. The clipboard keeps the text copied in this visit, not
  images or files. Display scale is the browser's zoom, so the scale buttons only say so. The agents
  panel is the set-up view; signing in runs in a terminal. A Bluetooth icon shows when the browser has
  Web Bluetooth. Programs that draw with GL (Chromium, GTK 4) do so on the page's WebGL2 through unkernel's
  renderer, and their windows arrive as GPU images (`?gpu=0` keeps everything in software). Sound plays through the browser (unkernel's sound card, PipeWire inside); an image built
  before `build-arch.sh` installed PipeWire's sound halves gets them from `addon.txz` (`tools/make-addon.sh`). Chromium's video is decoded by the browser's own decoder
  (unkernel's VA-API driver on WebCodecs; `?va=0` turns it off); libva comes in the same add-on.
- Not there: the camera, power and keyboard panels, and anything else that needs Hyprland itself. Asking
  for a panel that is missing says so. (Updated: the lock screen, screenshots and recording are listed
  above; this line used to name them as missing.)

From a local server it is ready about 3 s after the page opens and the menu opens in about 10 ms, against
12 s and 1.5 s for the page that runs Hyprland. (Updated: from the live site a first visit takes about
13 s and a return visit 6 to 7 s; `docs/measurements.md`.)
