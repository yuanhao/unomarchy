# Coding agents inside ARM64 Linux

[Hybrid execution in Pi](hybrid-pi.md) · [Upstream performance review](upstream-performance.md)

[Runtime responsiveness, desktop redraws and live workloads](runtime-performance.md)

[Resuming Pi and Python from VM snapshots](app-snapshots.md)

[ARM64 register addressing and agent profiles](arm-registers.md)

[ARM64 compilation thresholds and vector execution](arm-execution.md)

14 December 2026 · [Other Linux apps](app-performance.md) · [Tuning log](performance-tuning.md)

## What this improves

The local experiment lets Linux execute selected files from a read-only
mount. It keeps four large executables off the guest writable disk. No host
process runs the agents. No credentials, project directory, shell environment
or host home directory are mounted. The public desktop, agent installation
commands, existing user profiles and relay configuration are unchanged.

The four executables total 916 MiB. Across four first version checks, the
guest requested 207 MiB through the mount, down 77% from 916 MiB when
copying them in full. Host verification still reads every byte. This saves
guest I/O and storage, with no reduction in package download size.
Linux still needs memory for executable pages and application state.

## Local trial

Use the feature checkout with its dependencies and arch-next.erofs.
On macOS use the system tar with zstd support. On Linux install zstd if
needed. The preparation command downloads four pinned vendor packages,
checks archive hashes and extracts only the named Linux binaries into a new
directory. Allow about 1.2 GiB free. Review package terms before using them.
No executables are committed or redistributed.

```sh
pack=$(mktemp -d)/pack
bash tools/prepare-agents.sh "$pack"
echo "$pack"
AGENT_LAB=1 PORT=19170 IMAGE=arch-next.erofs node serve.mjs
```

Open [the local lab](http://127.0.0.1:19170/agent-lab) in desktop Chrome.
Wait for the desktop, then choose one or more files together. Each name,
size and SHA-256 must match. Web Crypto buffers one whole executable at a
time, up to 313 MiB of input plus temporary allocations. After verification
the mount serves file slices. Leave the selected files intact. Dismiss the
banner and run any selected command in the guest terminal.

```sh
/mnt/agents/codex --version
/mnt/agents/claude --version
/mnt/agents/opencode --version
PI_SKIP_VERSION_CHECK=1 /mnt/agents/pi --version
/usr/local/bin/yoyo --version
```

Remove the version argument to try startup. Use explicit paths since commands
on PATH can be installers. This is a disposable offline test. Reload to
discard changes and select again. Do not enter credentials. Pi gets a minimal
package.json beside its executable because the bare binary otherwise reports
0.0.0. The version check for Pi therefore tests metadata discovery. The
digest identifies the actual build. Extra resources such as Codex helpers,
Pi documentation, fd and ripgrep are outside this experiment.

## First use and repeat

Apple M2, Node 24.7.0 with JSPI, four vCPUs, 2 GiB per VM. One run per
mode on a fresh VM, same order as below, isolated empty working directories
and homes per tool. Repeat immediately reuses that home and VM. Times in ms.
First copy total includes copying from the same local mount, chmod and
version check. Mount first includes only the version check. Both exclude
host hashing, VM boot, mounting, download and extraction. Copying is a
controlled comparison, not a measurement of the usual package installer.

| Build | Copy cost | Copy first total | Mount first | Copy repeat | Mount repeat |
| --- | ---: | ---: | ---: | ---: | ---: |
| yoyo 0.7.1, in image for both | 0 | 75 | 70 | 66 | 58 |
| Codex 0.177.4 | 1,566 | 1,641 | 208 | 42 | 54 |
| Pi 1.8.0 | 525 | 12,200 | 12,142 | 10,835 | 11,426 |
| Claude Code 2.1.346 | 1,558 | 1,665 | 589 | 80 | 101 |
| OpenCode 1.19.6 | 1,046 | 17,633 | 16,820 | 16,066 | 16,845 |

Codex and Claude Code benefit most on first use. Already copied executables
were faster on repeat in this run. Pi and OpenCode reread roughly 44 and
54 MiB respectively on the second invocation. Even with the files already
copied, both took over ten seconds. Storage alone cannot fix their startup.
Treat small differences as noise until repeated across machines.

## Interactive startup

A separate 100 × 30 pseudo-terminal run searched for a specific screen
message. The harness answers cursor and device probes, sends no keystrokes
and stops after a marker or a 90 s deadline. Terminal escapes can look like
text, so first output is not counted as readiness.

| Agent | Time to marker | Observed state |
| --- | ---: | --- |
| yoyo | 411 ms | Provider selection |
| Codex | 2,780 ms | Sign-in options |
| Pi | 14,834 ms | No models available |
| Claude Code | 3,151 ms | Connection error, then exit |
| OpenCode | Timeout | No verified prompt in 90 s |

OpenCode also sent terminal capability probes in a separate run. A missing
marker could reflect terminal emulation, different prompt wording or the
offline environment. No signed-in sessions, code edits, tool execution,
model inference or response latency were measured. These results cannot
establish an improvement for an agent already in use.

## Execution profile and next experiment

In a separate reverse-order profile, OpenCode's first version check had
10,182 decoded and 13,408 compiled samples out of 23,743 user samples.
Pi had 8,435 decoded and 11,084 compiled out of 19,674. Both had roughly
43% decoded and 56% compiled. The sampler missed many ticks and the host
ran other diagnostics during profiling. Treat these as directional sample
shares, not a division of elapsed time. The two paths both warrant attention.

Next, measure a real terminal with a local deterministic provider fixture.
Compare process launch, time to the first editable prompt, an offline file
search and a second task in the same process. Reusing an already initialized
process could avoid repeated startup. Require explicit session boundaries
and test cancellation, memory use and project isolation before considering
any background process. Keep the general Linux app suite as a regression
check for ARM changes.

## Reproduce

Run from the repo root, with the same pack path in each command. Use a
dedicated server for the lab. Its geo lookup and built-in relay are disabled.
The ordinary server does not expose the lab unless AGENT_LAB=1 is set.

```sh
node --test test/agents.test.mjs
node --experimental-wasm-jspi tools/bench-agents.mjs "$pack" --copy
node --experimental-wasm-jspi tools/bench-agents.mjs "$pack"
node --experimental-wasm-jspi tools/bench-agents.mjs "$pack" --pty
node --experimental-wasm-jspi tools/bench-agents.mjs "$pack" --profile --reverse
# Optional end-to-end check with Chrome and the lab server running
node tools/check-agent-lab.mjs "$pack"
```

[Recorded rows](agent-performance.json) include bytes returned by file
reads, including repeat reads and Pi metadata. In PTY rows use markerMs
for the outcome. The ms field also includes observation and cleanup.
The timing runs preceded the addition of JIT counters. The profile rows
include those counters. Use fresh VMs and alternate order with --reverse
for additional trials. Check timeouts and errors explicitly.

## Verification limits

The in-app browser reached the desktop and enabled the picker, then
disconnected during selection. Standalone headless Chrome did not launch
here. After disabling geo and relay on the dedicated lab server, HTTP checks
verified the redirect, response policy and local configuration. A separate
Node run used a simulated picker with real File objects and the lab module.
It rejected a bad size, verified all four files, mounted them in a real
ARM64 VM and returned all four expected versions. A full browser selection
and launch remains unverified. Keep this experiment local.
