# Contributing

Thanks for wanting to help. This is a small project with one maintainer, so small, focused changes are
the easiest to take.

## Before you start

- **A bug or a browser it does not start in:** open an issue with the template. That is already a
  contribution.
- **A change of more than a few lines:** open an issue first and say what you want to do, so nobody
  builds something that cannot be merged.
- **Omarchy itself, unkernel or wland:** those are separate projects. Changes to them go to them.

## Share a lesson or theme example

[Explore the Omarchy lessons](https://unomarchy.com/learn) and [suggest a desktop exercise or correction](https://github.com/yuanhao/unomarchy/issues/new?template=lesson.yml). You can also send a pull request directly. [The contribution guide](docs/contributing-guides.md) explains the offline build and checks. To edit an existing lesson, change its copy in `lessons/` and run `npm run learn:build` and `npm run learn:check`. Each new interactive exercise needs a desktop check in `site/desktop-lessons.mjs`.

## Run it

Needs Node 22+, Docker (to build the image) and a Chromium-based browser, Firefox or Safari with JSPI.

    npm install
    bash image/fetch-omarchy.sh
    docker run --rm --privileged --platform linux/arm64 -v $PWD:/w debian:trixie bash /w/image/build-arch.sh
    node tools/make-pack.mjs
    node serve.mjs            # http://localhost:8790

The README's "Run it locally" has the notes on each step, and "Where things are" says which file does
what. `docs/fast-page.md` describes every feature of the machine's page.

## Test

    node --test test/relay.test.mjs      # who the relay answers
    node test/fast.test.mjs              # the machine's page end to end (about 1 minute)
    node test/desktop.test.mjs           # the Hyprland page end to end (about 4 minutes)
    node test/return.test.mjs            # return visits

Run `test/fast.test.mjs` before sending a change to anything in `site/` named `fast*` or `guest-fast.sh`, and add a
check to it for what you changed.

## What a good change looks like

- **It stays Omarchy.** The page reads Omarchy's own files and scripts; it does not copy or reinvent
  them. If Omarchy does something one way, so does this.
- **It is generic.** No special cases for one website or one program.
- **Numbers are measured.** A claim about speed comes with how it was measured, and goes in
  `docs/measurements.md` with its date.
- **Nothing new leaves the browser.** No new requests to other sites, no new data in `track.mjs`.

## Licence

unomarchy is MIT (`LICENSE`). By sending a change you agree that it is yours to give and that it is
licensed under the same terms.
