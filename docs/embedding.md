# Embed a Linux exercise in your site

Use an Unomarchy card to let readers practice a command, try a tool or follow
a desktop tutorial. The card includes the steps and a hint. It loads the
Linux runtime only when a reader starts a session.

## Add a card to a blog or course

1. Open a lesson such as [Make your first directory](https://unomarchy.com/learn/linux).
   For a standalone app, find Terminal, Vim or Python on [Explore](https://unomarchy.com/explore).
2. Expand **Embed on your site** and copy the HTML into a custom HTML block.
   Keep the link underneath for readers whose platform filters iframes.
3. Preview the published article in a fresh browser window. Try the steps,
   reveal a hint and open the exercise. Check the narrowest layout you support.

Here is an example for a lesson with usage counts switched off.

```html
<iframe title="Make your first directory in Linux"
  src="https://unomarchy.com/embed/learn/linux?track=0"
  loading="lazy" referrerpolicy="no-referrer" allow="cross-origin-isolated"
  style="width:100%;height:480px;border:0;display:block"></iframe>
<a href="https://unomarchy.com/learn/linux?track=0"
  target="_blank" rel="noopener noreferrer">Open the Linux lesson ↗</a>
```

| To offer | Use this iframe path | Use this fallback link |
| --- | --- | --- |
| An interactive desktop tutorial | `/embed/learn/omarchy` | `/learn/omarchy` |
| A Linux exercise | `/embed/learn/linux` | `/learn/linux` |
| A Vim exercise with a file check | `/embed/learn/vim` | `/learn/vim` |
| An empty editor to practice in | `/embed/app/vim` | `/app/vim` |
| A shell or Python prompt | `/embed/app/terminal` or `/embed/app/python` | `/app/terminal` or `/app/python` |

If your site restricts frames with Content Security Policy, allow
`https://unomarchy.com` in its `frame-src` policy. A plain link works on
platforms that strip embedded HTML. No host JavaScript or API key is needed.

## Show a technique from your own project

For a portfolio about log analysis, publish a small example with invented
events in your article. Put a Terminal card beside the example so a reader can
try the pipeline. For a guided challenge with a built-in check, [contribute a
lesson](contributing-guides.md) using the same sample and the result you
expect. After review and publication, embed that lesson by its assigned ID.
Readers start with a clean environment each time.

For help writing a new exercise and its HTML, give an agent the
[lesson skill](../site/skills/unomarchy-lesson/SKILL.md). [Load and review its
JSON](contributing-guides.md#draft-with-an-agent) in the editor. Keep the
HTML as a template until the approved ID works on the deployed site.

## Where the exercise runs

On an ordinary site, **Open in new tab** starts the exercise on Unomarchy.
Desktop tutorials always use a new tab for keyboard shortcuts and room for
multiple windows.

For a compatible, cross-origin isolated host **Run here** also appears for
standalone apps and terminal-based lessons. The reader can run the app and
check a Linux exercise inside the article. The virtual machine runs in the
reader's browser. Test the first download and memory use on a typical student
device before sharing with a class.

For inline execution use HTTPS, a browser with shared memory and WebAssembly
JSPI, and cross-origin isolation through every ancestor of the frame.
A dedicated host page can use these response headers.

```http
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

Keep `allow="cross-origin-isolated"` on the iframe. A restrictive host
Permissions Policy must also allow delegation to Unomarchy.
[Chrome's isolation guide](https://web.dev/articles/coop-coep#isolation_in_iframes)
and [MDN's permissions reference](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Permissions-Policy/cross-origin-isolated)
explain the requirements. Test on a dedicated page first. These headers can
affect popup integrations and third-party resources. The card and new-tab
link work without changing a host's isolation policy.

## Privacy and scope

- Each launch starts fresh. Inline work and checks stay in the temporary
  guest. After quitting the terminal or editor in a lesson, you can still
  select **Check my work**. Select **End session** to discard the files
  and return to the card. Reloading also discards the files. A separate
  tab starts its own session. Browser caches may retain read-only assets.
- Card sessions leave course progress unchanged. They have no messaging
  bridge to the article, guest network relay or host clipboard bridge,
  even when someone opens the card URL directly. Gradebook integration
  and custom project uploads are outside this preview.
- Published lesson and app IDs select reviewed activities. A link cannot
  supply a script, files, a system image or credentials. To suggest a new
  activity, see [contributing guides](contributing-guides.md).
- Loading the frame contacts Unomarchy for the card assets. It sends no
  analytics event for a view. An explicit launch, inline readiness and
  successful inline grading can send usage counts using an ID scoped to
  the card. The article URL, commands and file contents stay out of these
  counts. Global Privacy Control or `?track=0` disables them. Include
  `?track=0` on both the iframe and the fallback link to opt out.

## Check a local build

From the repository root, run the route checks and then the browser test.
The browser test serves the article and the card from different loopback
origins. Set `IMG` to a matching local image to include real Linux execution.

```sh
node --test test/embed.test.mjs
node test/embed-browser.test.mjs
IMG=arch-next.erofs node test/embed-browser.test.mjs
```
