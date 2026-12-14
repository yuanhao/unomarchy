# ARM64 register addressing and agent profiles

14 December 2026 · [Earlier interpreter work](arm-execution.md) · [Coding agent setup](agent-performance.md)

## Why try register addressing

We counted the decoded operations for five Linux agent version checks
using the same instrumentation as the desktop suite. Each agent ran in
an empty guest directory. No API credentials, model requests or external
connections were used. The four mounted builds and yoyo match the
[agent baseline](agent-performance.md). The counter run is separate
from the timing runs.

| Agent | Decoded operations | 64-bit load, immediate | Add immediate | Move | Conditional side exit | Vector ADD/SUB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| yoyo | 3,068,451 | 5.99% | 9.64% | 5.48% | 8.49% | 0.0003% |
| Codex | 16,884,843 | 8.73% | 8.75% | 5.74% | 7.70% | 0.0070% |
| Pi | 578,852,274 | 9.35% | 8.19% | 6.39% | 7.82% | 0.0455% |
| Claude Code | 6,286,816 | 7.75% | 8.53% | 6.58% | 6.10% | 0.0037% |
| OpenCode | 1,113,478,531 | 8.94% | 8.07% | 6.59% | 7.77% | 0.0506% |

[Raw counts](arm-agent-counts.jsonl) cover decoded dispatches only.
A dispatch may correspond to multiple guest instructions or to an
emulator operation. They exclude instructions running inside translated
blocks and do not give CPU time. The vector column is the subset of
generic operations matched by the earlier SIMD experiment.

Loads, adds and moves are common in both [desktop workloads](arm-vector-counts.jsonl)
and agents. A shared operation is finding a guest register in the emulator's
register array. This made a register addressing change worth testing.

## Implementation and safety checks

[The experiment](../tools/arm-registers.mjs) rewrites 161 address
calculations inside a private copy of user_mode_loop in the pinned
e33fa0c SMP module. It moves the conversion to a 32-bit Wasm memory
address before the shift, mask and addition. Each expression grows
by one byte. Whether the host already optimizes the original is an
empirical question.

The decoded word holds three eight-bit register fields at bits 8–15,
16–23 and 24–31. The shift amounts 5, 13 and 21 leave the register
index scaled by eight after masking with 2040. None selects a bit
above 31. The low 32 bits of a sum depend only on the low 32 bits of
the operands. Guest register data stays 64-bit. Neither guest virtual
addresses nor the memory translation and permission checks are narrowed.

The original kernel must match its SHA-256, function layout and all
three expected site counts. [Tests](../test/arm-registers.test.mjs)
execute both Wasm expressions for 11,520 combinations of register,
field, base and unrelated bits against an independent arithmetic
reference. They also check module boundaries. No binary is installed.

## Timing results

[Application rows](arm-registers-apps.jsonl) · [Agent rows](arm-registers-agents.jsonl) · [Assembly loops](arm-registers-family.jsonl)

Apple M2, Node 24.7.0, unkernel e33fa0c. Each time is one observation
in milliseconds. The first four columns are wall time. The next two
are reverse-run process CPU time, including Node's workers and JIT
compiler. CPU time can exceed wall time when several threads run.
The CPU metric was added after the initial stock run, so only the
reverse pair has both sides. The last column is peak host busy
percentage across the four observations of each workload.

| Task | Stock | Narrow | Reverse stock | Reverse narrow | Reverse CPU stock | Reverse CPU narrow | Peak busy % |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| shell-sort | 834 | 842 | 804 | 796 | 1220 | 1212 | 93 |
| git-search | 92 | 94 | 96 | 87 | 333 | 288 | 100 |
| vim-edit | 882 | 807 | 827 | 788 | 1171 | 1107 | 96 |
| sqlite | 911 | 910 | 913 | 850 | 1205 | 1124 | 93.1 |
| python | 1001 | 939 | 1007 | 890 | 1396 | 1162 | 94.5 |
| gzip | 383 | 353 | 403 | 374 | 615 | 575 | 93.7 |
| image | 2703 | 2528 | 3020 | 2598 | 8110 | 7360 | 98.5 |
| chromium-start | 5167 | 5446 | 5642 | 5374 | 15711 | 14498 | 98.4 |
| chromium-script | 6132 | 5717 | 6647 | 5430 | 20751 | 17090 | 98.5 |
| yoyo | 112 | 114 | 62 | 54 | 92 | 86 | 96.7 |
| codex | 348 | 467 | 260 | 260 | 338 | 311 | 100 |
| pi | 13142 | 15503 | 12424 | 14093 | 19961 | 22861 | 94.7 |
| claude | 680 | 776 | 720 | 753 | 1240 | 1162 | 92.8 |
| opencode | 18534 | 19673 | 20521 | 20080 | 36628 | 36689 | 95.3 |

## Decision

**Keep the stock kernel.** In the first two pairs Vim, SQLite, Python,
gzip, ImageMagick and the Chromium script all finished sooner with
narrowing. SQLite's first difference was only 1 ms. The host was less
busy for the modified VM in all twelve of those observations. The
reverse desktop comparison also recorded lower process CPU time in
all nine tasks, but this alone cannot distinguish the instruction change
from contention, JIT decisions and scheduling. Interpreter loops varied
too. For example, the median load group in the two modified VMs took
5.69 and 3.40 ns, compared with 4.06 and 3.45 ns in the stock VMs.

Pi and Claude Code took longer with the change in both orders. OpenCode
and yoyo changed direction, and Codex tied in the reverse run after a
slower forward run. These are first version checks only. They do not
measure time to a usable prompt or any model call. No browser-hosted
deployment or public configuration changed.

## Follow-up measurement

[Additional forward pair](arm-registers-cpu.jsonl) used fresh VMs with
process CPU timing enabled on both sides. Reproduce in this order.

```sh
node --experimental-wasm-jspi tools/bench-apps.mjs time
node --experimental-wasm-jspi tools/bench-apps.mjs time --registers
```

All nine elapsed times fell in this additional pair. Host busy percentage
also fell for every modified measurement. Six of nine process CPU times
fell. Shell sort, Python and gzip used more process CPU time despite
finishing sooner. The Chromium script took 7,257 vs 6,124 ms elapsed
and 20,421 vs 19,709 ms of process CPU time. Avoid quoting the elapsed
difference as an emulator speedup.

A useful next test would interleave stock and modified VMs on an idle
host and require similar host load, repeated timings and a real terminal
prompt. For Pi and OpenCode, measure how much initialization can be reused
between actions in a single guest process before changing more handlers.

## How to repeat

Use the feature checkout with Node 24, dependencies, arch-next.erofs and
the local pack from the [preparation guide](agent-performance.md).
The output directory must be new.

```sh
bash tools/bench-registers.sh "$pack" /tmp/register-results
node tools/arm-comparison.mjs --registers /tmp/register-results
node --test test/arm-registers.test.mjs
```

Omit the directory from the comparison command to read the committed
runs. For a single application suite, use the following command and
repeat without the option to get a stock control.

```sh
node --experimental-wasm-jspi tools/bench-apps.mjs time --registers
```

The counter run uses a worker import to read four private per-CPU
counter pages. For interpreter timings each fresh VM runs four rounds
of twelve assembly loops. Each assembly group runs 8,000,096 times.
For application timings each suite uses a separate fresh four-vCPU,
2 GiB VM. Both comparisons use stock, modified, modified, stock order.
The second pair reverses workload order except for Chromium, which
stays last. Agent timings exclude host verification and VM boot.
