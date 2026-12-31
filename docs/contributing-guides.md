# Contribute a runnable example

Start with one thing a reader can do in a fresh browser session. A keyboard shortcut, a theme comparison, a tiny programming exercise or a class activity makes a good first contribution.

## Suggest an example

[Open an issue](https://github.com/yuanhao/unomarchy/issues/new) or send a pull request. Issues and contributions are public. Use sample text that anyone can share. Include the following details.

- A title, the intended reader and one useful result.
- A starting link, such as `/try/gruvbox`, `/app/vim` or `/learn/git`.
- Two to four steps and the exact result someone should see.
- A small variation and a hint for someone who gets stuck.
- The browser, keyboard layout and operating system you tried.
- Credit for creators, permission to reuse any material and the attribution you want displayed. A handle is enough.

For a correction or removal request, include the guide address and the step or attribution that needs attention. Share no personal files, secrets, student information or recordings.

## Teaching with a link

Open [Explore](https://unomarchy.com/explore) and choose Teachers. Copy a lesson link. The recipient gets the guide and can start the exercise in a temporary environment. A direct app or theme link opens a fresh session straight away. Reloading or closing that session discards changes. Test the link on classroom hardware before a lesson. Ask learners to show the expected result and then change one input. Each student works separately.

## Working on the website

1. Edit the reviewable data in `tools/build-pages.mjs`. Its `lessons` entries feed the lesson index, guides and Explore. Existing app paths and theme names come from the supported runtime and Omarchy packages. Use only a fixed, reviewed path. Send new runtime behavior for a separate code review with tests.
2. Run `node tools/build-pages.mjs` with the image package manifest (`arch.packages.txt`) present. The generator needs the matching Omarchy packages, a tar with zstd support, and sips or ImageMagick for new previews. It updates the generated pages, sitemap, theme list, homepage FAQ and llms.txt.
3. Run `node --test test/guides.test.mjs`. Check the generated output into the same change. Omit local caches, downloaded packages and Linux images.
4. Open the guide at desktop and mobile widths. Follow its exercise using just the written steps. Try a fresh session, reload, and confirm the saved desktop stays separate. Check the keyboard-only path, the copied link and the fallback if clipboard access is denied.

Editors review links and lesson content before adding them to the collection. A public URL selects a known experience. It cannot supply shell code, guest file paths or third-party disk images. Keep explanations readable beside the running lesson, link to original projects where relevant and recheck steps when updating Omarchy.
