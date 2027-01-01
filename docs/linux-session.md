# Browser Linux session API v1

The vanilla ES module [linux-session.mjs](../site/linux-session.mjs) provides the isolated runtime for a single window. The host supplies the browser builds of `unkernel` and `wland` under `/vendor/` and serves the guest image with byte ranges. Use COOP `same-origin`, COEP `require-corp`, and a secure context with shared memory and WebAssembly JSPI.

```js
import { openLinuxSession, sessionVersion } from "/linux-session.mjs";

if (sessionVersion !== 1) throw Error("Unsupported runtime");
const session = await openLinuxSession({
  container: document.querySelector("#surface"),
  distro: { kind: "http", url: new URL("/arch-next.erofs", location.href).href,
            chunkSize: 262144 },
  argv: ["/usr/bin/bash", "--noprofile", "--norc", "-i"],
  onStatus: message => console.log(message)
});
session.focus();
const exitCode = await session.ended;
```

The guest needs a writable temporary `/home/user`, Foot, Bash, wland, and the programs the host offers. A fresh copy-on-write filesystem is used each time. The chosen app signals readiness with the Wayland title `Ready`. The module returns the kernel handle `vm`, `focus()`, the exit promise `ended`, and `readyMs` measured from startup. By default exit releases the VM. Set `hold` for trusted post-exit inspection, then call `await session.vm.stop()`. Setup failures release the VM. Clipboard access defaults off and requires a top-level page.

The interface is for trusted client code. Look up fixed argument vectors in [solo.mjs](../site/solo.mjs). Never forward URLs, example commands or external messages as program arguments or code. A host may pass a trusted `prepare(vm)` function for fixed initialization, plus `scale` and `onExit`. Session code has no network relay, persistent disk, analytics, authentication, user database, product domain or other project checkout dependency.

Keep the adapter source in the checkout so builds remain reproducible. Make incompatible revisions explicit via `sessionVersion`. Run the standalone app and embed tests before accepting updates.
