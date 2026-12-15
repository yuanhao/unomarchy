// Fixed operations on a disposable guest's pipes. The SDK supplies metadata
// including env and cwd. Only consume the bytes explicitly sent on stdin.
const limit = 32 * 1024 * 1024;
function bound(max, name) {
  let total = 0;
  return new TransformStream({
    transform(bytes, out) {
      total += bytes.byteLength;
      if (total > max) throw Error(name);
      out.enqueue(bytes);
    }
  });
}

export function desktopFilters() {
  if (typeof CompressionStream !== "function" || typeof DecompressionStream !== "function"
      || typeof AbortSignal.any !== "function" || typeof AbortSignal.timeout !== "function") return {};
  let active = 0;
  return {
    async "uno-gzip"({ args, isTTY, stdin, stdout, stderr, signal }) {
      async function fail(message, code) {
        const writer = stderr.getWriter();
        try { await writer.write("uno-gzip: " + message + "\n"); }
        catch {} finally { writer.releaseLock(); }
        return code;
      }
      const decode = args.length === 1 && args[0] === "-d";
      if ((!decode && args.length) || isTTY.stdin || isTTY.stdout)
        return fail("usage: uno-gzip [-d] < input > output", 2);
      if (active >= 2) return fail("busy", 1);
      active++;
      try {
        const cancel = AbortSignal.any([signal, AbortSignal.timeout(60000)]);
        const filter = decode ? new DecompressionStream("gzip") : new CompressionStream("gzip");
        // Allow gzip framing and incompressible data on the compressed side.
        const packed = limit + 65536;
        await stdin.pipeThrough(bound(decode ? packed : limit, "input"))
          .pipeThrough(filter).pipeThrough(bound(decode ? limit : packed, "output"))
          .pipeTo(stdout, { signal: cancel, preventClose: true });
        return 0;
      } catch (e) {
        if (signal.aborted) return 1;
        return fail(["input", "output"].includes(e.message) ? "size limit exceeded" : "stream failed or timed out", 1);
      } finally { active--; }
    }
  };
}

export function enableFilters(q, keep) {
  return !keep && q.get("keep") === "0" && q.get("boost") === "1";
}

// Only the explicit offline demonstration starts this command. No arguments
// come from the query string. Keep the fixture and all outputs in the guest.
export const archiveDemo = String.raw`#!/bin/bash
cd ~
python3 - <<'PY'
import subprocess, tempfile, time
from pathlib import Path
from statistics import median

print("\n  Unomarchy   /   Archive comparison\n",flush=True)
print("  4 MiB of generated logs. Checking every result against the original.",flush=True)
with tempfile.TemporaryDirectory() as tmp:
    folder=Path(tmp)
    original,packed,plain=(folder/name for name in ('input','archive.gz','output'))
    block=b''.join(b'{"file":"index.ts","line":%d,"found":true,"id":"%08x"}\n' % (i,(i*2654435761)&0xffffffff) for i in range(4096))
    original.write_bytes((block*25)[:4194304])
    commands=[['gzip','-n','-6','-c'],['/run/kw/bin/uno-gzip']]
    results=[[],[]]
    for turn in range(5):
        for i in ([0,1] if turn%2==0 else [1,0]):
            with original.open('rb') as src,packed.open('wb') as dst:
                start=time.monotonic()
                subprocess.run(commands[i],stdin=src,stdout=dst,check=True)
                elapsed=(time.monotonic()-start)*1000
            with packed.open('rb') as src,plain.open('wb') as dst:
                subprocess.run(['gzip','-dc'],stdin=src,stdout=dst,check=True)
            subprocess.run(['cmp','-s',original,plain],check=True)
            if turn: results[i].append(elapsed)
        print("  Warm-up complete" if not turn else "  Round %d   %6.1f ms Linux   %6.1f ms browser" % (turn,results[0][-1],results[1][-1]),flush=True)
    linux,host=map(median,results)
    print("\n  Median   %.1f ms → %.1f ms   (%.2fx speedup)" % (linux,host,linux/host))
    print("  All 10 archives verified with GNU gzip and cmp.\n")
PY
echo 'Try it yourself:  printf hello | uno-gzip | uno-gzip -d'
exec bash -l
`;
