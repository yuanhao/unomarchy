# Resuming an initialized Linux application

14 December 2026 · [Prior agent measurements](agent-performance.md) · [Raw Node measurements](app-snapshots.jsonl)

**A packed Pi checkpoint answered a fresh state request in 1.324 s,
compared with 20.191 s from a fresh VM.** The current unkernel API
checkpoints a whole machine. The experiment gives one application a
disposable VM of its own. Restoring it cannot insert a process into an
existing desktop. Restoring the desktop itself would roll back every
other app and could lose work. The lab never touches a running desktop.

## Try it locally

Run from the feature checkout with its dependencies and arch-next.erofs.

```sh
AGENT_LAB=1 IMAGE=arch-next.erofs PORT=19172 node serve.mjs
```

Open [the local snapshot lab](http://127.0.0.1:19172/snapshot-lab).
Choose **Run Python + SQLite** for a self-contained test or **Choose Pi
executable** for the Linux ARM64 pi file from the [agent pack](agent-performance.md).
The browser checks the size and SHA-256 before mounting that file read-only.
No other host files are mounted. Each button starts a complete experiment.
Leave several GiB available for the VM, snapshot and temporary buffers.
The lab has no guest networking, no login and no persistent snapshot
storage. Closing the page discards the experiment. No snapshot binary is
included in the repository.

## What happens

1. Start a fresh four-vCPU, 1 GiB ARM64 Linux VM with unkernel e33fa0c.
   Start a detachable terminal in a clean home and working directory.
   Run Pi 1.8.0 in RPC mode without session persistence, or a Python
   program that builds a 10,000-row SQLite database in memory.
2. Wait for a successful get_state response with a fresh request ID.
   Validate the empty Pi session or the database sum of 49,995,000.
   A terminal echo looked like success in an early pilot, so the parser
   requires the matching command, response type, success and request ID.
   The pilot is excluded. Ask again for the live-process baseline.
3. Stop at a consistent point with snapshot({stop:true,dropCaches:false}).
   Preserve the file cache. Restore twice from this memory image, then
   encode the original snapshot and restore twice more from those bytes.
   Encoding leaves out all-zero 64 KiB memory chunks. Decoding still
   requires a full-size VM. Neither representation is written to disk.
4. Recreate the same VM configuration and read-only mount. Reattach
   the existing terminal with replay disabled. Check the original session
   ID and a fresh response. Timing ends there. After timing, change
   the session name, check it, then create a guest-only file. Each new
   restore must start without the previous name or file. Stop each copy.

## Results

Apple M2, Node 24.7.0 with JSPI. Three independent cold starts per app
and six restores of each kind per app. Each row gives medians. Startup
includes boot, process launch and the first checked response. Restore
includes VM creation, terminal reattachment, the checked response and,
for packed snapshots, decoding. Pi verification, downloading and reading
a checkpoint from storage are excluded. Capture and encoding are paid
once per template. Cold runs always precede their restores, so host
caching and load can affect the ratios.

| Program | Cold | Live request | Memory restore | Packed restore | Cold / packed |
| --- | ---: | ---: | ---: | ---: | ---: |
| Pi | 20,191 ms | 147 ms | 1,455 ms | 1,324 ms | 15.25× |
| Python + SQLite | 4,240 ms | 25 ms | 1,094.5 ms | 1,139 ms | 3.7× |

| Program | Capture | Encode | Memory image | Packed size |
| --- | ---: | ---: | ---: | ---: |
| Pi | 135 ms | 98 ms | 1,024 MiB | 202.8 MiB |
| Python + SQLite | 99 ms | 51 ms | 1,024 MiB | 128.8 MiB |

All 24 Node restores passed the session and guest-file checks. Pi packed
restores ranged from 1,220 to 1,708 ms. The two restore modes are close
enough that this sample cannot establish which is faster.

The in-app browser separately completed one Python + SQLite trial.
Cold took 3,442 ms, live 14 ms, capture 51 ms and encoding 23 ms.
Memory restores took 275 and 242 ms. Packed restores took 399 and
396 ms for 130.9 MiB. All four passed. The browser connection dropped
during Pi file selection, so browser Pi timing remains unverified.
No model inference, sign-in, interactive terminal rendering, Chromium,
Codex, Claude Code or OpenCode was benchmarked in this experiment.

## Reproduce the Node trial

Set the pack variable to the prepared directory. Use one process at
a time. The [shared trial](../tools/snapshot-trial.mjs) runs on both
hosts. The [terminal parser](../tools/snapshot-session.mjs) ignores
unrelated output. JSONL contains only app and phase labels, checks,
sizes and timings.

```sh
for app in pi python pi python pi python; do
  node --experimental-wasm-jspi tools/bench-snapshot.mjs "$app" "$pack" || break
done
node --test test/snapshot.test.mjs
```

## Decision and limits

Keep the lab opt-in. The very first launch still initializes everything.
Keeping a process running is faster for another request in the same
session, at the cost of resident memory. A checkpoint helps when the
process must stop and a clean state will be needed again. The packed
image is large enough that downloading it can erase the time saved.

A checkpoint contains guest memory, including session identifiers and
possibly keys, buffers, open files and random generator state. The
session identity is deliberately identical on restore. The two mutation
checks demonstrate rollback for those specific changes only. Do not
distribute snapshots of user sessions or share them across users.
Before any persistent rollout, address per-user storage, identity and
entropy renewal, exact image and kernel compatibility, invalidation on
writes, safe fallback to cold boot, and reconnection of lost sockets.
The pinned runtime requires matching disks, devices, mount paths and CPU
count. External mounted files remain separate. Existing TCP connections
do not survive. GUI window and compositor state would also need explicit
handling. A practical next step is a single-user disposable agent VM with
an explicit workspace mount and a user-controlled suspend action.
