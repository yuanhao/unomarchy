# Security

## Reporting a problem

Please report it privately: on this repository's **Security** tab, choose **Report a vulnerability**.
That reaches the maintainer without making the problem public. Please do not open a public issue for
something that could put visitors at risk.

Say what you found, how to reproduce it, and which browser and address you used. You will get an answer
as soon as the maintainer has read it; this is a one-person project, so allow a few days.

## What matters most here

- **The relay** (`deploy/relay/`, and the Worker in `deploy/worker.mjs`). It opens TCP connections on
  behalf of visitors. Ways around the human check, the per-visitor limits, or the refusal of private
  addresses and mail ports are the most serious kind of report.
- **The page and the machine's boundary.** Anything that lets the machine in the tab, or a website
  opened inside it, read or change things in the visitor's browser beyond what the page hands over
  (keyboard, pointer, clipboard text, a tab opened on request).
- **What leaves the browser.** The page says files and settings are never uploaded and that usage counts
  carry nothing typed (`track.mjs`). A case where that is not true is a security problem.

## What is not ours to fix

Problems inside Omarchy, Arch Linux packages, unkernel or wland belong to those projects. If you are not
sure where a problem lives, report it here and it will be passed on.

The machine in the tab is a sandbox to play in, not a hardened one. Do not keep secrets in it that you
would not keep in a browser tab.
