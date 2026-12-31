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

The snapshot comes from the ordered lesson list in the course page’s structured data. It requires the seven introductory IDs. Only the local preview uses the checkout's unpublished catalog. A course update requires a new snapshot after the corresponding guides are live.

## Preview and test

Use Node 22 or newer and install repository dependencies. From the project root, run the following commands. The browser test requires Chromium available to Playwright.

```sh
npm run learn:check
npm run learn:home
node test/learn-brand-browser.test.mjs
wrangler dev --config deploy/learn/wrangler.jsonc --local
```

The local Worker previews the branded page. Its links point at the public course, so a new lesson may not yet be accessible at its destination. Use `npm run learn:preview` to test new lesson content on the local site. Automated tests intercept cross-site traffic and PostHog.

## Publish the homepage independently

The homepage uses the `unomarchy-learn` Worker and the single custom domain specified in [its configuration](../deploy/learn/wrangler.jsonc). The only binding contains the four static assets. The main site’s deployment and image storage have a separate lifecycle.

1. After an approved course release, verify the live guides at `unomarchy.com/learn`. For a homepage-only change, use the existing public catalog.
2. Build the public snapshot and check the number of published lessons and the editor status. The build fetches only the fixed public course, its listed guides and the editor when listed. It stops on an invalid catalog, redirect or missing page.
3. Review the browser check and dry run. Verify that only `unomarchy-learn` and `learn.unomarchy.com` are configured. Run the final deployment command only with approval for this site.

```sh
node deploy/learn/build.mjs --live
node test/learn-brand-browser.test.mjs
wrangler deploy --config deploy/learn/wrangler.jsonc --dry-run
wrangler deploy --config deploy/learn/wrangler.jsonc
```

Verify the home page and its assets over HTTPS. Check `/linux?track=0`, the exercise link, an unknown ID and a fresh quiz. Verify that direct access to the primary course still works. If necessary, roll back only the Learn Worker to the last known working deployment. If the main catalog changes during rollback, rebuild the homepage against that public version.

See [Learn analytics](learn-analytics.md) for the separation between homepage visits and in-course outcomes.
