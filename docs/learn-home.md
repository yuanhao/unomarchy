# Unomarchy Learn

[learn.unomarchy.com](https://learn.unomarchy.com/) is the educational homepage. Its three-question quiz works without starting a Linux session. The guide links open the existing course on [unomarchy.com/learn](https://unomarchy.com/learn). The Linux guest, download cache, exercises, editor and course progress all stay on the original site.

## Addresses

| Learn address | Destination |
| --- | --- |
| `/` | Branded homepage, practice quiz and published lesson list |
| `/#lessons` or `/#teach` | Lesson library or teaching resources |
| `/linux` or `/learn/linux` | The guide at `unomarchy.com/learn/linux` |
| `/play/linux` | The exercise at `unomarchy.com/play/linux` |
| `/learn` | The course and progress at `unomarchy.com/learn` |
| `/create-lesson` | The editor, once it appears in the published course |

The Worker returns temporary redirects only for catalog entries. Unknown lesson IDs return 404. The education homepage has its own canonical URL and sitemap. Existing guide, embed and exercise URLs retain their original host. Use the existing [embed instructions](embedding.md) for a blog or course.

The snapshot uses the ordered lesson list in the course page’s structured data and its chapter headings. The seven original lessons remain available. Contributions appear in their own section. Only the local preview uses the checkout's unpublished catalog. A course update requires a new snapshot after the corresponding guides are live.

## Preview and test

Use Node 22 or newer and install repository dependencies. From the project root, run the following commands. The browser test requires Chromium available to Playwright.

```sh
npm run learn:check
npm run learn:home
node test/learn-brand-browser.test.mjs
wrangler dev --config deploy/learn/build/preview/wrangler.json --local
```

The local Worker previews the branded page. Its generated configuration has no public routes. The production configuration reads only from `build/release/`. Its links point at the public course, so a new lesson may not yet be accessible at its destination. Use `npm run learn:preview` to test new lesson content on the local site. Automated tests intercept cross-site traffic and PostHog.

## Publish the homepage independently

The homepage uses the `unomarchy-learn` Worker and the single custom domain specified in [its configuration](../deploy/learn/wrangler.jsonc). The only binding contains the four static assets. The main site’s deployment and image storage have a separate lifecycle.

1. After an approved course release, use the corresponding checkout. Confirm that `unomarchy.com/learn` lists the expected lessons. Run the commands below in sequence and stop if any check fails.
2. Build with `--live`. The catalog, chapter assignments and editor status must match the checkout. The build verifies each canonical guide, its link to the matching exercise, the exercise entry module and, for the expanded course, the editor and each embed card. It fetches HTML only. A failed check removes the generated release entry point, so a stale build cannot ship.
3. Review the browser check and dry run. Verify that only `unomarchy-learn` and `learn.unomarchy.com` are configured. Run the final deployment command only with approval for this site.

```sh
node deploy/learn/build.mjs --live
node test/learn-brand-browser.test.mjs --live
wrangler deploy --config deploy/learn/wrangler.jsonc --dry-run
wrangler deploy --config deploy/learn/wrangler.jsonc
```

For a homepage-only change while the primary site runs an older release, replace the build command with `node deploy/learn/build.mjs --published`. This intentionally uses the existing public catalog and still checks all its destinations. Keep the browser command and dry run above.

Verify the home page and its assets over HTTPS. Check `/linux?track=0`, the exercise link, an unknown ID and a fresh quiz. Verify that direct access to the primary course still works. If necessary, roll back only the Learn Worker to the last known working deployment. If the main catalog changes during rollback, rebuild the homepage against that public version.

See [Learn analytics](learn-analytics.md) for the separation between homepage visits and in-course outcomes.
