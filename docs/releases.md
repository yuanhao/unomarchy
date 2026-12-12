# Releases

A release is a tag on `main`, a GitHub Release with its notes, and a deploy of exactly that commit.
Between releases the live site may run ahead of the last tag; the version it shows is the one in
`site/version.mjs`.

## The number

One version for the whole project, `0.x.y`:

- **x** goes up when a release has something new a visitor can see or use.
- **y** goes up when a release only fixes things.
- **1.0.0** is a decision, not a count: the day the project is called finished enough to stand behind.

The number is written in `site/version.mjs`. `package.json` and the top entry of `CHANGELOG.md` must say
the same, and `scripts/release.sh` refuses to go on when they do not.

## The image

The system image has its own schedule (a new Omarchy, new packages) and no number of its own. Each
changelog entry names the image it shipped with: the Omarchy version and the day it was built. A
release that changes the image carries an **Image** section, because a machine kept in a visitor's
browser keeps only its home folder across a new image.

## Where the version shows

The homepage's footer, the top of the licences page (`site/about.html`), every usage count (`version`),
and the issue templates ask for it.

## Making one

1. On a branch: raise the number in `site/version.mjs` and `package.json` (`npm version --no-git-tag-version 0.2.0`
   does the second), and add the entry at the top of `CHANGELOG.md` as `## v0.2.0 · 2026-12-30`
   with **New**, **Fixed** and **Image** as they apply. Open a pull request and merge it.
2. On `main`, up to date:

       bash scripts/release.sh             # checks only; changes nothing
       bash scripts/release.sh --publish   # the same checks, then deploy, live check, tag, GitHub Release

The checks: the three places agree on the number; the tag does not exist yet; nothing is uncommitted
and `main` matches GitHub; no key, token or private path in the tracked files; the relay's tests and
the machine's end-to-end test pass. `IMAGE_FILE=other.erofs` picks the image to test and deploy
(default `arch.erofs`). The image itself is uploaded only with `WITH_IMAGE=1`.

`--publish` then deploys, starts one machine on the live site (`tools/live-check.mjs`) and checks the
site reports the new version, and only then tags and publishes the notes. If the live check fails
there is no tag: fix and run it again.
