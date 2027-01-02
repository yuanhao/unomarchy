# Contribute an Omarchy lesson

The [eight lessons](https://unomarchy.com/learn) cover window focus, tiling, workspaces, shortcuts and themes. A useful contribution might be a clearer hint, a more reliable desktop check or a variation that helps someone adapt a shortcut to their own workflow.

## Suggest a change

1. Open a lesson and try the steps in a fresh desktop. Try a wrong action too. Record the browser, keyboard layout, expected outcome and what you saw.
2. [Propose a lesson or correction](https://github.com/yuanhao/unomarchy/issues/new?template=lesson.yml). Include the existing lesson URL if applicable. Give the shortcut on a physical Omarchy desktop and its browser equivalent, such as Super + Enter on Omarchy and Alt + Enter here.
3. Include a GitHub handle if you want public credit. Share only original or appropriately licensed material. Keep private files, credentials, screenshots and student details out of the issue. Contributions are public under this repository’s MIT license.

## Propose a new lesson

You can submit a lesson in plain language through the [lesson form](https://github.com/yuanhao/unomarchy/issues/new?template=lesson.yml). For example, describe how you would open two terminals, move one to a second workspace and verify the first stayed in place. Include a hint for someone who accidentally moved both. If a particular theme or app matters, include its public project link.

A maintainer checks that the task works in the browser, reviews the steps and adds a desktop check before publication. A suggestion can become a new lesson or improve an existing one. For a published lesson, the optional author credit links to the contributor’s GitHub profile.

## Share a theme or app

[Submit a public project link](https://github.com/yuanhao/unomarchy/issues/new?template=showcase.yml) for review. Include creator credit and one thing to try in Omarchy. Maintainers check relevance, licensing and browser compatibility before featuring a project. Links in issues stay on GitHub until reviewed. Submitting a link does not run code or import settings.

Submit a theme that works with Omarchy’s own theme tools. Include the Omarchy version and steps for applying it. Reviewers check the theme on the real Hyprland and Quickshell desktop, including the bar, wallpaper and a new terminal. Browser CSS alone cannot supply an Omarchy theme. Only packaged themes with a reviewed identifier can open from an Unomarchy link.

For a demo already available in [Explore](https://unomarchy.com/explore), use **Copy link** on its card. The link opens a fresh session with that built-in theme or app. It does not contain your own files or configuration.

## Edit a lesson

Use Node 22 or newer. The course build uses the checked-in theme list and runs offline. Edit a source in [lessons/](../lessons/) and keep the slug stable so existing links and completion marks continue to work. See the [workspace challenge](../lessons/arrange.json) for a complete example.

- Use the `omarchy` track and a unique, consecutive `order` starting at 1. The lowercase slug matches the filename.
- Give the lesson a title, goal, time estimate of 1–15 minutes, two to eight steps, expected result, hint and variation. A pair of backticks identifies a command or shortcut. Write browser shortcuts like `Alt + Enter`.
- Optional `author` credits a GitHub handle without the @. Optional `solution` provides one to eight steps shown on request.
- Each step must match a reviewed [desktop check](../site/desktop-lessons.mjs). The [validator](../tools/lesson-schema.mjs) rejects unknown activities and executable content fields. For a new desktop interaction, propose the check and corresponding browser tests for review. Keep the [homepage catalog](../deploy/learn/catalog.mjs) in sync with any change to the set of supported activities.

```sh
npm run learn:build
npm run learn:check
```

Commit the source with the regenerated catalog, index, static guides, Explore and sitemap. Explain how you tested the change. To preview, install dependencies with `npm ci` and run `npm run learn:preview`. Open [the local course](http://127.0.0.1:8790/learn). The guides work without an image. For a live desktop, follow the [image instructions](../README.md) or set `IMAGE` to a matching local image.

## Review and teaching

Try the lesson on a narrow screen, check keyboard and touch controls, reload for a clean attempt, and verify credit, copied links and the [embed](embedding.md). Confirm the wrong action leaves the current step open and the intended result advances it. The [test guide](playground.md#check-a-change) covers browser and desktop checks.

Share `/learn/<slug>` for the instructions or `/play/<slug>` for a fresh desktop. Try changing one step and ask the learner to explain what happened. A completion mark indicates a locally observed result.

For changes to the Omarchy packages, shortcut pages or theme list, use `node tools/build-pages.mjs` with the matching package manifest as described in the [full generator](../tools/build-pages.mjs). Both build paths share the course renderer.
