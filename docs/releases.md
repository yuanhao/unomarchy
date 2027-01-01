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

For the v0.4.0 Unomarchy Learn public beta, use the existing Omarchy 4.6.1 image and its matching packs. In a clean checkout
of the release branch, run the checks with the following command.

```sh
IMAGE_FILE=arch-next.erofs bash scripts/release.sh
```

The expected image is `arch-next-41f8af888f85.erofs`. Keep the same `IMAGE_FILE` setting
when running the publish step from the merged commit on `main`.

## Where the version shows

The homepage's footer, the top of the licences page (`site/about.html`), every usage count (`version`),
and the issue templates ask for it.

## Making one

1. On a release branch, update `site/version.mjs` and the project version in `package.json`
   and `package-lock.json`. Add the release entry at the top of `CHANGELOG.md` with a heading
   such as `## v0.4.0 · 2026-12-31`. The first line below that heading introduces the GitHub
   release. Include **New**, **Fixed** and **Image** as they apply. Open a pull request and merge it.
2. From the merged commit on `main`, run the checks. Run the second command only when
   authorized to deploy, tag and publish. These examples use the current browser image.

       IMAGE_FILE=arch-next.erofs bash scripts/release.sh
       IMAGE_FILE=arch-next.erofs bash scripts/release.sh --publish

The checks: the three places agree on the number; the tag does not exist yet; nothing is uncommitted
and `main` matches GitHub; no key, token or private path in the tracked files; the course checks, the relay's tests and
the machine's end-to-end test pass. `IMAGE_FILE=other.erofs` picks the image to test and deploy
(default `arch.erofs`). The image itself is uploaded only with `WITH_IMAGE=1`.

`--publish` then deploys, starts one machine on the live site (`tools/live-check.mjs`) and checks the
site reports the new version, and only then tags and publishes the notes. If the live check fails
there is no tag: fix and run it again.

## Releasing new lessons

The main course contains eight Omarchy desktop lessons. Before releasing the change from v0.4.0, set `LEGACY_COURSE_ORIGIN` on the main Worker to the separate, verified HTTPS origin serving the earlier general course. Use a bare origin without a trailing slash, path or query. Keep this binding in the configuration used for later releases.

Verify the [legacy route map](../site/legacy.mjs) with `node --test test/legacy.test.mjs`. Check that the actual destination serves each former guide, exercise and embedded card at the same path. Test the previous authoring address too. Confirm that only the opt-out `?track=0` survives and that an ordinary blog can still open the exercise from an embed. For local checks, the preview server also accepts a loopback HTTP origin via the same environment variable.

Without the binding, old activity links fall back to a standalone app or app card and the old authoring link opens the course index. Those fallbacks do not preserve the exact exercises. Verify the destination before switching the public routes.

Check the course index, first and last desktop activities, standalone apps and an embedded card before updating the separate [Learn homepage](learn-home.md#publish-the-homepage-independently). Follow its release checks from the same commit, then check the new catalog, redirects and analytics opt-out over HTTPS.
