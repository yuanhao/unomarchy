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

// A stream abort waits for an in-flight write. Release the filter slot at
// the deadline even when the SDK is still draining a blocked guest pipe.
async function untilAbort(work, signal) {
  let stop;
  const aborted = new Promise((_, reject) => {
    stop = () => reject(signal.reason);
    if (signal.aborted) stop();
    else signal.addEventListener("abort", stop, { once: true });
  });
  try { return await Promise.race([work, aborted]); }
  finally { signal.removeEventListener("abort", stop); }
}

export function desktopFilters() {
  if (typeof CompressionStream !== "function" || typeof DecompressionStream !== "function"
      || typeof AbortSignal.any !== "function" || typeof AbortSignal.timeout !== "function") return {};
  let active = 0;
  return {
    async "uno-gzip"({ args, isTTY, stdin, stdout, stderr, signal }) {
      const cancel = AbortSignal.any([signal, AbortSignal.timeout(60000)]);
      async function fail(message, code) {
        const writer = stderr.getWriter();
        try { await untilAbort(writer.write("uno-gzip: " + message + "\n"), cancel); }
        catch {} finally { writer.releaseLock(); }
        return code;
      }
      const decode = args.length === 1 && args[0] === "-d";
      if ((!decode && args.length) || isTTY.stdin || isTTY.stdout)
        return fail("usage: uno-gzip [-d] < input > output", 2);
      if (active >= 2) return fail("busy", 1);
      active++;
      try {
        const filter = decode ? new DecompressionStream("gzip") : new CompressionStream("gzip");
        // Allow gzip framing and incompressible data on the compressed side.
        const packed = limit + 65536;
        const options = { signal: cancel };
        const transfer = stdin.pipeThrough(bound(decode ? packed : limit, "input"), options)
          .pipeThrough(filter, options).pipeThrough(bound(decode ? limit : packed, "output"), options)
          .pipeTo(stdout, { ...options, preventClose: true });
        await untilAbort(transfer, cancel);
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
