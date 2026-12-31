// Registration and navigator.serviceWorker.ready can both stay pending.
// The image supports ordinary HTTP ranges, so never block Linux on the cache.
export function bootWorker(sw, timeout = 4000) {
  return new Promise(resolve => {
    const done = () => {
      clearTimeout(timer);
      sw.removeEventListener?.("controllerchange", done);
      resolve(sw.controller || null);
    };
    const timer = setTimeout(done, timeout);
    sw.addEventListener?.("controllerchange", done);
    sw.register("/sw.js").then(reg => {
      // An update uses skipWaiting + clients.claim. Give it a chance to
      // take control before asking the previous worker for a newer pack.
      if (!reg || (sw.controller && !reg.installing && !reg.waiting)) done();
    }, done);
  });
}

// An existing desktop service worker controls /app/* as well. Let an older worker
// upgrade before asking for app data to avoid loading a desktop pack by mistake.
export async function soloDistro(image) {
  let sw;
  try { sw = navigator.serviceWorker; } catch { /* storage disabled */ }
  const enabled = window.UNOMARCHY_SOLO_PACK;
  let supportsSolo = false;
  if (sw && (enabled || sw.controller)) {
    try {
      const worker = await bootWorker(sw);
      if (worker) {
        supportsSolo = await new Promise(resolve => {
          const {port1, port2} = new MessageChannel();
          const done = ok => { clearTimeout(timer); port1.close(); resolve(ok); };
          const timer = setTimeout(() => done(false), 350);
          port1.onmessage = e => done(e.data === "solo");
          worker.postMessage({type: "supportsSolo"}, [port2]);
        });
      }
    } catch { /* browser can still serve ordinary HTTP ranges */ }
  }
  const compact = enabled && supportsSolo;
  const url = new URL("/" + image, location.href);
  url.searchParams.set("solo", "1");
  if (compact) url.searchParams.set("pack", "solo");
  // A tab still controlled by a pre-playground worker only knows about two
  // packs. Reuse its smaller desktop pack instead of fetching the full one.
  else if (sw?.controller && !supportsSolo) url.searchParams.set("pack", "fast");
  return { kind: "http", url: url.href, chunkSize: enabled ? 65536 : 262144 };
}
