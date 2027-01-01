# Unomarchy Learn

[learn.unomarchy.com](https://learn.unomarchy.com/) introduces eight hands-on Omarchy desktop lessons. Pick a lesson to open its guide. Choosing a theme under the desktop screenshot loads a different preview. It leaves the desktop settings alone. The homepage never starts Linux. The guest, its download cache and course progress stay on [unomarchy.com](https://unomarchy.com/learn).

## Addresses

| Learn address | Destination |
| --- | --- |
| `/` | Omarchy overview and theme previews |
| `/#lessons` or `/#desktop` | Eight desktop lessons in course order |
| `/workspaces` or `/learn/workspaces` | The guide at `unomarchy.com/learn/workspaces` |
| `/play/workspaces` | The exercise at `unomarchy.com/play/workspaces` |
| `/learn` | The course and progress at `unomarchy.com/learn` |

The 15 previous non-desktop lesson IDs still forward to their original primary-site addresses for compatibility. The homepage omits them from its list. Legacy redirects discard referral tags and all query values except an opt-out. The former `/create-lesson` shortcut opens the course overview. Unknown addresses return 404.

Each lesson opens a fresh desktop. Use the [embed instructions](embedding.md) to link a lesson from another page. The homepage sends its own page view and counts explicit course and guide clicks. It never records preview choices. See [Learn analytics](learn-analytics.md).

## Preview and test

Use Node 22 or newer and install repository dependencies. The browser test requires Chromium available to Playwright. From the project root, run the following commands.

```sh
npm run learn:check
npm run learn:home
node test/learn-brand-browser.test.mjs
IMAGE=arch-next.erofs npm run learn:local
```

Substitute the name of the existing local image if necessary. The paired preview serves the [Learn homepage](http://localhost:29631/) and [course](http://127.0.0.1:29630/learn) on separate loopback ports. Set `LEARN_PORT` and `PORT` to change those ports. Guide links on the homepage use the local course with analytics disabled. The browser check intercepts both production origins and analytics in memory.

For a Worker-only preview, run `wrangler dev --config deploy/learn/build/preview/wrangler.json --local` after `npm run learn:home`. Its links point at the public site. The preview has no public routes. Production reads only from `build/release/`.

## Publish the homepage independently

The homepage uses the `unomarchy-learn` Worker and the single custom domain specified in [its configuration](../deploy/learn/wrangler.jsonc). The only binding contains the static assets. The main site’s deployment and image storage have a separate lifecycle.

1. Publish the primary course first. Confirm that `unomarchy.com/learn` has exactly the eight expected Omarchy guides. The previous mixed catalog will fail the build.
2. Build with `--live`. The ordered catalog, guide links and durations must match the checkout. The build checks each canonical guide, the link to its matching exercise, the desktop entry module and the embed card. It fetches HTML only. A failed check removes the generated release entry point.
3. Review the browser check and dry run. Verify that only `unomarchy-learn` and `learn.unomarchy.com` are configured. Run the final deployment command only with approval for this site.

```sh
node deploy/learn/build.mjs --live
node test/learn-brand-browser.test.mjs --live
wrangler deploy --config deploy/learn/wrangler.jsonc --dry-run
wrangler deploy --config deploy/learn/wrangler.jsonc
```

For a homepage-only change, `node deploy/learn/build.mjs --published` can use the current titles and timings from the live course. It still requires all eight known Omarchy lessons and checks every destination.

Verify the homepage and its assets over HTTPS. Check `/workspaces?track=0`, the exercise link, an unknown ID and a legacy redirect. Verify that direct access to the primary course still works. If necessary, roll back the Learn Worker to the last compatible deployment.
