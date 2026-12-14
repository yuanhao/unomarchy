# Internet access during local development

Run the development server from a terminal on your Mac that can resolve
public hostnames and open outbound connections. With dependencies and
the default arch.erofs image already in place, run `node serve.mjs` and
open [the local desktop](http://localhost:8790/desktop). Keep the process
running. The same server supplies the image and the WebSocket relay.
There is no second process or origin flag to configure.

For the performance build with arch-next.erofs, use an unused port.

```sh
IMAGE=arch-next.erofs PORT=19083 node serve.mjs
```

Open [the performance desktop](http://127.0.0.1:19083/desktop?native=early&keep=0).
This link creates a disposable session. Save files outside the guest
before reloading it. Use [the regular desktop](http://127.0.0.1:19083/desktop)
to use the normal storage policy. Different ports and hostnames have
separate browser storage.

## How the desktop selects a relay

The first matching rule wins for both desktop modes.

1. `?net=0` keeps Linux offline.
2. An explicit valid `relay` parameter selects a relay for this boot.
   `?relay=1` means the standalone relay on 7878. A URL such as
   `?relay=ws://127.0.0.1:19082/` selects another loopback port.
3. The development server advertises `/wisp/` in its own config.js.
   The browser uses its current host and port. The server requires
   the WebSocket Origin to match the request Host exactly. Use the
   same spelling of localhost or 127.0.0.1 throughout.
4. Without the development setting, the public desktop uses the saved
   relay preference and otherwise starts offline.

Switching a running VM requires a new boot. Opening the setup page
does not reroute an existing VM. Remove old relay parameters from a
bookmark to return to automatic selection.

## When a standalone relay is useful

A desktop server inside a restricted development environment may be
able to serve local files while its outbound connections are blocked.
A separate relay running in your own Mac terminal can serve that
desktop. For a desktop already running on port 19080, use the following
command from the repository root.

```sh
node relay/relay.mjs --port 19082 --origin http://127.0.0.1:19080
```

Open [that desktop with the separate relay](http://127.0.0.1:19080/desktop?relay=ws://127.0.0.1:19082/).
The standalone relay trusts https://unomarchy.com by default. Its
optional `--origin` adds an exact scheme, hostname and port. It can be
repeated for another trusted origin. Never add an untrusted site.
`--lan` controls access to private destinations and is unnecessary for
public websites. Keep it off. Stop a standalone relay with Ctrl+C.

## Diagnose the connection in two steps

1. Check the relay greeting at `/internet.html` on the same origin.
   For a standalone relay append the same `?relay=ws://127.0.0.1:19082/`
   used on the desktop. A 403 indicates an origin mismatch. A refused
   connection usually means the process stopped or the port is wrong.
2. Check the complete route from the **Linux terminal inside the desktop**.

```sh
curl -I --max-time 15 https://example.com
```

An HTTP response verifies a real request. A WebSocket greeting alone
only verifies the browser-to-relay connection. If the relay logs
ENOTFOUND, check DNS on the relay host. EPERM on connect indicates
the OS or execution environment denied an outbound connection.
If Linux can reach the site but Unomarchy Web cannot display it,
try Linux Chromium or a regular host tab. Web uses the host browser
connection directly, and sites can block embedded pages.

Run `node --test test/relay.test.mjs` for the local policy and selection
checks. They do not require external network access.

## Repeated port 443 refusals

The bundled relay carries TCP. A page advertising HTTP/3 can cause Linux
Chromium to attempt QUIC over UDP. The relay rejects that stream. Data
already on its way can then arrive after the stream has been removed.
A refusal followed by an unknown-stream warning can therefore accompany
a successful HTTPS page load. The warning by itself does not identify
the protocol. A blocked destination address can produce a refusal too.

To compare on a desktop with the local standalone relay on 19082, start
a disposable session with
`/desktop?keep=0&relay=ws://127.0.0.1:19082/&quic=0`. Remove `quic=0` for
a control. For the built-in development relay omit the relay parameter.
Save work before changing sessions. These sessions lose guest files
on reload. The switch affects Linux Chromium on the page-drawn desktop
only. It requires an explicit `keep=0` and an active relay selection.
It does not enable UDP, change address restrictions or modify saved
profiles. If a page still fails, check the relay host's DNS and whether
HTTPS works from inside Linux. Do not enable LAN access to fix QUIC.

See the [controlled test](performance-tuning.md#tcp-only-relay-and-chromium-quic)
for results and limitations.
