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
