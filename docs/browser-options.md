# Choosing browser performance settings

Open **Options** (`/options.html`) on a build that includes the performance
branch. Choose **Processors** and **Render scale**, then select **Start**.
Copy the generated link to reuse the same settings. Save your work before
restarting. A restart ends the current session even on a persistent disk.

## Resize and scroll

The page-drawn desktop now waits briefly for each Linux app to acknowledge resize requests while dragging. Use `/desktop?resize=immediate` to compare with the previous behavior.

To try faster wheel stops in Linux Chromium, choose **This visit only** and **Skip scroll animations in Linux Chromium**, or use `/desktop?keep=0&scroll=instant`. Scrolling moves in more abrupt steps. This session discards changes on close. Omit the scroll option for the usual animation. See the [interaction results](interaction-performance.md).

## Try one change at a time

| Goal | Processors | Render scale | Desktop path |
|---|---|---|---|
| Start with defaults | Automatic (up to 4) | Full resolution | `/desktop` |
| Keep text sharp while testing more CPUs | 6 | Full resolution | `/desktop?cpus=6` |
| Reduce pixel work on a high-DPI screen | Automatic | 70% | `/desktop?render=70` |
| Try both on an eight-core desktop | 6 | 70% | `/desktop?cpus=6&render=70` |

For each setting open the same page in **Linux Chromium**. Scroll down
and back, type into a text field, switch workspaces and check that clicks
land where expected. Compare the time to open Chromium separately from
scrolling. Keep the viewport, browser zoom and network settings the same.

- **Processors** sets the number of virtual CPUs. Extra CPUs can slow boot
  or compete with other apps. Six and eight are experimental. Automatic
  is a good starting point on smaller devices.
- **Render scale** requests a lower pixel density for Linux apps. At 2×,
  85%, 70% and 60% request 1.7×, 1.4× and 1.2×. The minimum is 1×.
  Try 85% if text looks soft at 70%. Some apps ignore the request.
- To reset, choose **Automatic** and **Full resolution** or remove only
  `cpus` and `render` from your link. Other query options remain independent.
  The UI defaults to full resolution when `render` is absent.

## Browser choice and startup

Use `/desktop?native=1` for the ◎ chooser. Linux uses your guest files,
profile and network. Unomarchy Web loads compatible pages on the host
connection, even when Linux is offline. Use Linux or a regular host tab
for sites that block embedding or require sign-in. These CPU and scale
tests measure Linux Chromium.

The save checkbox changes the Browser shortcut on this device. Choose
Linux and check Save to switch back. `native=0` bypasses the chooser for
one visit. `native=open` opens a host tile at startup.

### Browse while Linux starts

Choose **Browser choice → Open Unomarchy Web while Linux starts**.
For the earliest start choose **What is kept → This visit only**
(`/desktop?keep=0&native=early`). Files from this visit disappear on
reload. Use `/desktop?keep=1&native=early` to keep guest files. That
mode waits for Linux to check whether the stored image needs an upgrade.

Enter a public HTTPS address. Web uses the host connection. The Linux
button becomes available when the desktop is ready. Closing Web during
startup reveals the boot screen. Remove `native=early` to reset this
choice. See [measurements and limitations](browser-pipeline.md).

### Background preparation

Leave warmup on its automatic policy for everyday use. `warm=0` disables
preparation and `warm=1` requests it explicitly. Experimental standby
(`/desktop?standby=1&keep=0&warm=1`) can prepare a window on workspace 9.
On Options choose **This visit only**, at least 2 GB of memory and
leave Quiet off. Check **Prepare Linux Chromium on workspace 9**.
When 9 is underlined, click it to switch directly to the waiting
window. The usual Linux browser shortcut also claims it. The underline
indicates a mounted new tab. It cannot confirm that a page has painted.
Opening early may still take tens of seconds. Preparation uses CPU
and memory in the background. This mode requires a desktop and uses
a disposable session. **Files created with keep=0 disappear on reload.** Neither
standby nor warmup improves the speed of scripts already running.

See the [tuning log](performance-tuning.md) for measurements and
[benchmark guide](browser-performance.md) for repeatable tests.

### If the preview is blank or says “refused to connect”

Some sites refuse to appear inside another page. In a local test,
example.com rendered and www.google.com refused the embedded view.
Type the address and choose **New tab ↗** to use your host browser,
or **Chromium** to stay inside Linux. Both use the typed address.
**Preview** attempts an embedded view. The tile cannot reliably detect
a remote site's refusal, so it leaves the choice to you. Changing the
Linux relay does not affect the embedded view.

## Local experiments

These settings are for disposable guests. Save your work outside
the guest before restarting. Start with
`/desktop?keep=0&native=0&warm=0&idle=0` and change one variable at a time.

- Append `&sparkplug=1` on localhost or 127.0.0.1 to try eager guest
  JavaScript compilation. The [synthetic test](performance-tuning.md#v8-tiering-screen)
  showed a small benefit on object work. A live site may behave differently.
- Append `&quic=0` with a connected relay to disable QUIC for guest
  Chromium. It can reduce refused UDP requests. It did not prevent the
  YouTube playback error.

Remove the experimental parameter and boot another disposable guest
to revert. The ARM compilation and dispatch comparisons are developer
benchmarks only. They are not settings on the desktop.
