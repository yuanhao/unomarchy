# Contribute a lesson

A good first lesson teaches one skill that someone can demonstrate in a fresh terminal. A correction, a better hint or a new way to practice an existing skill is useful too.

## Try it without setting up a repository

1. Open the [lesson editor](https://unomarchy.com/create-lesson). Start with the reading-list example or replace it with your own idea.
2. Write a goal, two to eight steps, a hint and a variation. Give the reader an observable result. A pair of backticks marks inline code.
3. Choose a file or directory under the learner’s home folder. For a text file you can check its content and the final line break. Start the test terminal. Try a wrong answer first, then type the instructions and check again. The editor never runs instructions on your behalf.
4. Download the JSON before leaving. Drafts stay in this tab. Choose a GitHub handle for credit if you wish.
5. [Open a lesson proposal](https://github.com/yuanhao/unomarchy/issues/new?template=lesson.yml). Paste only the JSON you want to make public. You can also describe an idea in words. Include your test result, browser and keyboard layout. A maintainer can prepare the patch.

Contributions are public and use this repository’s MIT license. Share original or appropriately licensed material, use invented sample data and keep private files, credentials, recordings and student details out of examples. For a correction or removal request, include the lesson address and what needs changing.

## Draft with an agent

Open **Use an AI agent** in the [editor](https://unomarchy.com/create-lesson). Choose **Copy agent instructions** or download the self-contained [SKILL.md](../site/skills/unomarchy-lesson/SKILL.md) and give it to your agent. For a tool that accepts skill folders, keep the file inside a directory named `unomarchy-lesson`. The prompt contains the public instructions only. You choose which topic and examples to give your agent.

> Teach beginners to count matching log entries. Include a line that mentions an old error without reporting a new one. Give me JSON for the editor and an embed template for my blog.

Paste the returned JSON into **Paste lesson JSON** and choose **Load draft**. The editor accepts a single community file or directory check. Use the repository workflow below for multiple checks, file modes or a separate solution. Review every command before trying it in the temporary guest. Try both a wrong result and a changed input. Nothing in pasted JSON runs automatically.

The editor also accepts a previously exported draft. Loading a draft creates no public URL. After the exercise is reviewed and published, copy the HTML from its guide and test the [embed and fallback link](embedding.md) on your own page.

## Send a pull request

Use Node 22 or newer. The course build and its content checks run offline using the checked-in theme list. You can write a new lesson with just the exported JSON and Node. For an existing lab, edit its source under [lessons/](../lessons/).

1. Save your exported file as `lessons/<slug>.json`, or create a working sample with `npm run learn:new -- reading-list`. The command refuses to overwrite an existing file.
2. Edit the source and run `npm run learn:build`. This regenerates the catalog, index, static guides, Explore and sitemap. Repeat after edits.
3. Run `npm run learn:check`. Commit the source and generated changes together. Use a short branch name and explain how you tested the exercise. A single lesson can come directly as a PR.
4. To preview locally, install the repository dependencies with `npm ci` and run `npm run learn:preview`. Open `http://127.0.0.1:8790/learn/reading-list`. The guide works without a Linux image. To run `/play/reading-list` in that checkout, follow the [image instructions](../README.md) or set `IMAGE` to an existing matching image. The hosted editor can also test simple outcomes before submission.

## Format

Use one JSON object per file. Choose a short lowercase slug like `reading-list`. The Learn homepage reserves `learn` and `create-lesson` for navigation. New shell exercises use the `community` track and are listed alphabetically by slug after the curated lessons. The author and solution fields are optional.

```json
{
  "slug": "reading-list",
  "track": "community",
  "title": "Make a reading list",
  "minutes": 3,
  "goal": "Save a book title and read it back.",
  "steps": [
    "Run `mkdir reading` from your home folder.",
    "Run `echo Frankenstein > reading/list.txt`. Inspect the result with `cat reading/list.txt`."
  ],
  "result": "The file contains one book title.",
  "hint": "Use `ls reading` to check the file name.",
  "variation": "Append a second book using `>>`. What would one `>` do?",
  "checks": [
    { "kind": "directory", "path": "reading" },
    { "kind": "file", "path": "reading/list.txt", "content": "Frankenstein\n" }
  ]
}
```

- Use 1–15 minutes as a planning estimate. An optional `author` is a GitHub handle without the @. An optional `solution` is a list of example commands, shown on request.
- The [shared validator](../site/lesson-schema.mjs) accepts plain text. The guide escapes markup. A URL selects only a reviewed slug.
- Up to eight [checks](../site/lab-checks.mjs) can require a `file`, `directory` or `absent` path. Include at least one positive check. A file can include exact `content` up to 512 characters and an octal `mode` such as `"640"`. Omit content to accept any regular file. An empty string checks for a zero-byte file.
- Each path is relative to `/home/user` and has one to four components of 1–48 letters, digits, dots, underscores or hyphens. Start each component with a letter or digit. Do not use absolute paths, hidden files, shell expressions, links or duplicate checks.
- New desktop interactions, different programs, new check types and changes to ordered course tracks need a separate runtime review. Start with an issue. Keep command text and grading separate. Run only the fixed program and check an outcome that accepts equivalent approaches.

## Review and teaching

Review the source and generated diff. Check that the instructions work in an empty session, the wrong attempt fails helpfully and a different correct approach works. Confirm the result on a narrow screen, reload for a clean attempt, test the copied guide and [embed](embedding.md), and check credit. Avoid network access, elevated permissions, irreversible commands and downloads in beginner exercises. Runtime reviewers maintain the executable checks and tests.

After acceptance, share `/learn/<slug>` for the instructions or `/play/<slug>` for a fresh attempt. Give the group one variation and ask them to explain what changed. A completed exercise reports a local result. It cannot certify who performed it or what they learned.

For changes to the Omarchy packages, shortcut pages or theme list, use `node tools/build-pages.mjs` with the matching package manifest as described in the [full generator](../tools/build-pages.mjs). Both build paths share the course renderer.
