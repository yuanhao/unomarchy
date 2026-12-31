# Try Omarchy and share one task

Start the local server with the Arch image as described in the [README](../README.md).
Open [the homepage](http://localhost:8790/). Use a browser with WebAssembly JSPI
and cross-origin isolation. On a touch screen, use the bottom bar in the fast
desktop and standalone apps. Tap each shortcut key in order. **Super** then
**Enter** opens a terminal, **Super** then **2** switches workspaces, and
**Ctrl** then **C** interrupts a command. A modifier applies to one key.
Tap it again to cancel. Tap the cursor or anywhere inside the terminal to type. Use
**ABC** on the bottom bar to show or hide the phone keyboard, and **⋯**
for arrows.

## What each link opens

| Path | Behavior |
|---|---|
| `/desktop` | Standard desktop with the browser's normal storage preferences. Check the indicator before relying on a saved file. Open it for shortcuts, a tour or a link to the current packaged theme. |
| `/explore` | Browse the curated examples and choose an audience. Copy a link to a guide or a fresh session. |
| `/themes` and `/themes/gruvbox` | Inspect previews from the matching Omarchy packages. |
| `/try/gruvbox` | Apply Gruvbox with Omarchy's own command and open a terminal. Switch to workspace 2 to inspect the wallpaper. |
| `/learn` and `/learn/vim` | Read the steps, expected result and a variation before starting. |
| Eight Omarchy exercises from `/play/omarchy` to `/play/arrange` | Tile, focus, move and close windows. Change workspace, full screen, floating mode and theme. The page draws the fast shell. `/index.html` runs the separate Hyprland and Quickshell desktop. |
| Twelve shell exercises from `/play/linux` to `/play/project` | Use a real terminal and check files, contents, directories and permissions. Finish with a filtered log report. |
| `/play/vim`, `/play/python`, `/play/git` | Bonus exercises check a saved file, numeric answer or local repository. |
| `/create-lesson` | Draft one terminal activity, try it and export its JSON for [review](contributing-guides.md). |
| `/embed/learn/<slug>` and `/embed/app/<slug>` | [Preview cards](embedding.md) open a fresh session in another tab or run an app inline on compatible sites. |
| `/app/terminal`, `/app/vim`, `/app/python` | Open just Bash, Vim with `notes.md` or Python. These launch Foot and its child directly on the same Arch image. |

A local completion mark remembers which lessons passed in this browser. The Learn page can reset just those marks. Draft text, Linux files and submitted answers stay outside the progress store.

Every `/try`, `/play` and `/app` visit uses a temporary filesystem. Reloading,
closing or following another link discards the session. These links skip the
guest network relay and do not read a saved desktop. The browser may cache
read-only system files. Internet access is needed to download the runtime and
image. A different browser or device must download its own copy.

The [route table](../site/routes.mjs) accepts fixed identifiers. A copied link
selects a fresh experience. It does not carry files, terminal commands,
clipboard contents, a relay address, campaign parameters or a login.
`?track=0` follows same-site links and the copy controls. The desktop options
builder is separate. Reset requests cannot be copied there, and a reset URL
asks before deleting anything. Use `?keep=0` to try an ordinary desktop once.
With `?keep=1`, the desktop requests this browser’s saved disk. If another tab
holds it or storage is unavailable, the indicator says “Temporary”. Check the
indicator before starting work you plan to keep.

## Check a change

Run with the Arch image used for the site. Replace `arch.erofs` with your
local filename. The server and browser suites use loopback and disposable
profiles. If changing the image, rebuild packs for that exact image.

```sh
node --test test/{discovery,guides,compact-pack,telemetry,stream-pack,scroll-option}.test.mjs
npm run learn:check
node test/learn-browser.test.mjs
IMG=arch.erofs node test/create-lesson.test.mjs
IMG=arch.erofs node test/linux-labs.test.mjs
IMG=arch.erofs node test/embed-browser.test.mjs
node test/startup.test.mjs
IMG=arch.erofs node test/solo.test.mjs
IMG=arch.erofs node test/touch-keys.test.mjs
IMG=arch.erofs ALL_THEMES=1 node test/playground.test.mjs
IMG=arch.erofs node test/fast.test.mjs
IMG=arch.erofs node test/fast-pack.test.mjs
```

The startup test serves local pages in an isolated browser profile, intercepts
usage events and simulates unsupported browsers, blocked service workers and
stalled downloads. It needs no system image.

Omit `ALL_THEMES` to check only Gruvbox alongside the desktop lessons.
The complete sweep checks the guest theme name, wallpaper and terminal for
every entry. For the optional small downloads, follow the
[pack recorder and benchmark instructions](compact-packs.md).
See [contributing guides](contributing-guides.md) to add a lesson or rebuild pages.

Before release, run cold and return visits on representative hardware and
networks. Measure from navigation to the first successful action as well as
the ready signal. Check shortcuts against the host OS, behavior with storage
blocked or full, real touch keyboards, copy fallback, network failure and
recovery. Reopen copied links in a clean browser profile.

For the iPhone keyboard check, open a terminal on the desktop in Safari.
Dismiss the keyboard with Done and tap the blinking cursor on the first
line. Repeat several times, then type `ls` and press Return. Verify that the
prompt stays above the keyboard and the command runs. Check a tap with
the tour open and try **ABC**. Repeat at `/app/terminal` in the same tab.
Checking which element has focus in a desktop browser misses this failure.

## What the usage events mean

See the [course measurement guide](learn-analytics.md) for PostHog paths, funnel definitions and embed privacy. The main tracker runs on unomarchy.com. The educational homepage at learn.unomarchy.com counts its own visits and course links separately. Global Privacy Control and `?track=0`
disable it. The [event filter](../site/metrics.mjs) limits fields to known paths,
a broad channel, a known action, elapsed time, storage mode, a lesson ID or a
known share target as appropriate. The browser holds a random ID, a first
completion day and a single return flag. The site does not capture program
output, commands, query strings, clipboard content, screenshots or a session replay.

- Compare `desktop_start` with `desktop_ready` and `app_start` with `app_ready`
  by route and version. Include starts without readiness, and count explicit
  `start_failed` events separately. A slow or abandoned launch may send no error.
- Compare `lesson_complete` with starts for the same `/play` path. For desktop
  lessons, the page observes window, workspace and theme state. For app lessons,
  only a passing local check triggers completion. A result can be reproduced
  in different ways. It measures the observed outcome.
- `theme_ready` means the requested name and palette were read in the guest.
  `link_copy` records successful clipboard writes. Neither establishes that
  someone else opened the link or completed a task.
- `return_days_2_7` is true on the first additional completion one to six UTC
  calendar days after a browser's first completion. Compare only cohorts with a
  full observation window. A cleared profile, a shared computer, or changing
  devices can alter the result. Confirm independent reuse with volunteers.

Keep startup and task timing separate. Desktop readiness starts at the desktop
module, while lesson time includes navigation. Combine browser observations with
voluntary feedback before drawing conclusions about usability.
