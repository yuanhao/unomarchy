# What "production ready" means for unomarchy

One job: open a web address and be in Omarchy, to try it and learn it. Each line below is checked by
a test or a measurement before launch; the last column of the status table in the README says which.

## The visitor's experience

1. **One page, no setup outside the desktop.** The address opens a loading screen and then Omarchy,
   filling the window. No form, no account. One click takes it to real fullscreen.
2. **It is Omarchy.** Hyprland and Omarchy's shell, key bindings, themes, menus and scripts, unmodified,
   at a pinned commit. The page states what is underneath (Arch Linux ARM: that build works and is the default; the Debian one is kept) and
   that the project is unofficial.
3. **The keyboard works as Omarchy's.** SUPER bindings reach Hyprland. Where the browser keeps a key for
   itself, the page says which key to use, and fullscreen captures the rest where the browser allows.
   Copy and paste work both ways with the visitor's computer.
4. **The web works from inside.** The desktop's browser and terminal reach the internet.
5. **AI agents are set up inside.** yoyo is installed and listed with Omarchy's other agents; it and
   the others are configured in the desktop the way they are on a real install, over the machine's own
   network. The page never sees a key.
6. **Fresh by default, kept on request.** A visit starts from the clean image. A switch keeps the
   machine (files, settings, keys) in that browser's storage; another control wipes it.
7. **It says what is happening.** Loading shows progress in bytes; an unsupported browser, a failed
   download, a lost relay and a crashed machine each get a plain message and a way forward.

## Speed and size (measured, `docs/measurements.md`)

The first estimates here (10 s, 20 s, 150 MB) were written before anything was measured. A real
Arch-based Omarchy turned out larger than that: these are the measured values, and the bar a change
must not make worse.

8. Ready desktop on the live site: 13 to 16 s on a return visit, 24 to 34 s on a first visit (two runs, fast line). A
   change must keep a return visit under 20 s and a first visit under 40 s.
9. First-visit download to a ready desktop: 320 MB, then nothing on a return visit. The browser's
   190 MB arrives in the background afterwards. A change must keep the first under 350 MB.
10. Typing and window moves keep up: no visible lag on a 2021 or later laptop.

## Running it in public

11. **Hosting on Cloudflare**: the page and the image served with the headers the machine needs, byte
    ranges cached at the edge; deployable with one command from this repository.
12. **No shared relay** (changed 2026-12-13; before, a hosted relay behind a human check with limits
    per visitor): the machine goes online through a relay the visitor runs on their own computer, which
    answers only this page, listens on that computer only and refuses private addresses unless asked.
13. **No visitor data is collected** beyond what the limits need; no keys, no page content, no
    analytics that identify a person.
14. **Licences are honoured**: notices for everything in the image, and the source offer the GPL parts
    require, reachable from the page.

## The project itself

15. A fresh clone builds the image and runs the tests with documented commands.
16. Tests cover: boot to a ready desktop, a key binding, typing, copy and paste, web access from inside,
    an agent's setup and first answer, keep and wipe, each error message, the relay's limits.
17. Supported browsers are listed from tests, not assumed.

## Not in this version

Phones as a first-class target, multiple monitors, sound, accounts, sharing a machine by link.
