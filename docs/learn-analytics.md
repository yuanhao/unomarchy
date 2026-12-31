# Measuring Unomarchy Learn

The deployed site's existing PostHog client sends one page view for each top-level course page, guide, exercise, standalone app and lesson editor load. The [event filter](../site/metrics.mjs) accepts only known routes and properties. A local preview and automated tests send no production data.

## Educational homepage

The [Learn homepage](learn-home.md) uses the same PostHog project with an independent, origin-local random ID. Look for `$pageview` with `surface=learn_home` and `$current_url=https://learn.unomarchy.com/`. The `learn_open` event records a click on a listed guide, course or editor link. Its `target` is the canonical path on the main site. No quiz answers, input, arbitrary query values or parent URL enter these events. A direct short-link redirect renders no page and sends no event.

Count clicks and visits to the homepage separately from starts and outcomes on the main site. The fixed `utm_source=learn` handoff gives the main site a coarse `channel=learn` after the course update. Unique browsers across both hosts cannot be added together or joined person by person. A click is not proof of a successful exercise start. The main site's version filter does not apply to the independently deployed homepage.

The homepage honors Global Privacy Control and `?track=0`. Opted-out links and redirects carry only `?track=0`. The updated course pages also preserve the opt-out when opening the Learn homepage. Test the handoff with `npm run learn:home` and `node test/learn-brand-browser.test.mjs`.

## Suggested reports

| Question | Events and breakdown | Interpretation |
| --- | --- | --- |
| What do people visit? | Count `$pageview` by `$current_url`. Include `/learn`, `/learn/*`, `/play/*`, `/app/*` and `/create-lesson`. Filter by version and separate guide, exercise and app surfaces. | Direct visits to an exercise bypass its guide. Count both entry paths. |
| Can a learner start? | On one `/play/<id>` path, compare `desktop_start` with `desktop_ready` for Omarchy, or `app_start` with `app_ready` for terminal programs. Group by `section` and `lesson`. Inspect `start_failed` separately. | Include abandoned or stalled starts in the denominator. A ready event means the program opened. |
| Can a learner finish? | Order a funnel from the matching start to readiness and `lesson_complete`, requiring the same `lesson` in one visit. Compare with direct entries and examine time to result. | Window state or a local check supplied the outcome. Following a recipe is one form of success. Ask for a changed input to assess understanding. |
| Do people come back? | Among first-completing browsers, count another completion with `return_days_2_7=true`. Wait seven calendar days for each cohort. | A browser can be shared or cleared. One return flag covers all lessons. |
| Do other sites use the material? | Count `link_copy`, `embed_copy` and `embed_launch` separately. Group by `target`. Split `mode=tab` from `mode=inline`. For inline lessons, compare launch, `embed_ready` and `embed_complete` within one card. | Clipboard writes cannot prove publication. New tabs and inline work use separate identifiers. Ask the host for confirmation of independent reuse. |

Opening an iframe alone sends no PostHog event. Its first explicit launch creates a random ID in memory for the card, with channel `embed`. The parent site receives no messages or grades. There is no cross-site identifier or parent URL in the event. Embedded previews opened from our own copy controls opt out.

The main site honors Global Privacy Control and `?track=0`. If browser storage is blocked, the first-party tracker skips events. Course check marks are local to the browser and remain available with analytics disabled. Clearing those marks leaves the saved desktop and analytics settings alone. The author page records the fixed route only. Command text, file contents, answers, author drafts and arbitrary URLs stay outside analytics.

## Check before release

Run `node --test test/telemetry.test.mjs test/lessons.test.mjs` and `node test/learn-browser.test.mjs`. The latter intercepts the website and captures payloads in a disposable browser. It checks every generated guide and exercise. After an approved deployment, verify real production ingestion separately in PostHog. Browser tests cannot establish whether the destination accepted events.
