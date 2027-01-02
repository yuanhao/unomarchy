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

### Browser updates

A page-only release keeps the current Linux image. Use the same image file for testing and
publishing. The release script reads the deployed image name from `/config.js` before publishing
and compares it with the local filename and content hash. If they differ, check the selected
file. Only set `WITH_IMAGE=1` when shipping a new image.

For the v0.5.0 Omarchy course, use the existing Omarchy 4.6.1 image and its matching packs. In a clean checkout
of the release branch, run the checks with the following command.

```sh
WITH_LEARN=1 IMAGE_FILE=arch-next.erofs bash scripts/release.sh
```

The expected image is `arch-next-41f8af888f85.erofs`. Keep the same `IMAGE_FILE` setting
when running the publish step from the merged commit on `main`.

## Where the version shows

The homepage's footer, the top of the licences page (`site/about.html`), every usage count (`version`),
and the issue templates ask for it.

## Making one

1. On a release branch, update `site/version.mjs` and the project version in `package.json`
   and `package-lock.json`. Add the release entry at the top of `CHANGELOG.md` with a heading
   such as `## v0.5.0 · 2027-01-02`. The first line below that heading introduces the GitHub
   release. Include **New**, **Fixed** and **Image** as they apply. Open a pull request and merge it.
2. From the merged commit on `main`, run the checks. Run the second command only when
   authorized to deploy, tag and publish. These examples use the current browser image. Set `WITH_LEARN=1` for the two-site v0.5.0 release.

       WITH_LEARN=1 IMAGE_FILE=arch-next.erofs bash scripts/release.sh
       WITH_LEARN=1 IMAGE_FILE=arch-next.erofs bash scripts/release.sh --publish

The checks: the three places agree on the number; the tag does not exist yet; nothing is uncommitted
and `main` matches GitHub; no key, token or private path in the tracked files; the course checks, the relay's tests and
the machine's end-to-end test pass. `IMAGE_FILE=other.erofs` picks the image to test and deploy
(default `arch.erofs`). The image itself is uploaded only with `WITH_IMAGE=1`.

With `--publish`, the script deploys the primary site, checks its version and starts a machine. With `WITH_LEARN=1` it then verifies the live course, contribution links and Hyprland route, builds and tests the matching homepage, deploys Learn and verifies its live catalog, opt-out and assets. Only then does it tag and publish. For a primary-only release, the script checks that the current Learn homepage already links to the expected catalog before changing production.

If a check fails after the first deployment, there is no new tag. Correct the failure and rerun from the same commit, or restore the previous matching deployments together. Confirm both GitHub forms are available from the default branch before announcing the release.

## Releasing new lessons

Run the following checks on the release branch with the existing image. The browser tests intercept analytics locally. The eight Omarchy lessons are the complete catalog. Other lesson IDs and the former editor route return 404.

```sh
npm run learn:home
node test/learn-brand-browser.test.mjs
node test/learn-browser.test.mjs
IMG=arch-next.erofs node test/playground.test.mjs
IMG=arch-next.erofs node test/hyprland-theme.test.mjs
IMG=arch-next.erofs node test/solo.test.mjs
IMG=arch-next.erofs node test/embed-browser.test.mjs
```

Check the course index, first and last desktop activities, standalone apps and an embedded card before updating the separate [Learn homepage](learn-home.md#publish-the-homepage-independently). Follow its release checks from the same commit, then check the new catalog, redirects and analytics opt-out over HTTPS.
