// Local development server only. WATCH_VIDEO_ID selects a public test video.
;(async () => {
  const params = new URLSearchParams(location.search);
  if (location.hostname !== "127.0.0.1" || location.pathname !== "/watch-probe" ||
      ["keep","warm","idle","native"].some(k=>params.get(k)!=="0")) return;
  const video = "VIDEO_ID_HERE";
  if (!/^[\w-]{11}$/.test(video)) throw Error("Set a test video ID");
  const sleep = ms => new Promise(resolve=>setTimeout(resolve,ms));
  while (!window.readyMs) await sleep(500);
  const panel = document.createElement("pre");
  panel.style.cssText="position:fixed;right:4px;bottom:2px;z-index:999999;background:#121828;color:white;font:12px monospace;padding:6px;pointer-events:none";
  document.body.append(panel);
  const start = performance.now();
  const elapsed = () => Math.round(performance.now()-start);
  let mounted, titled, lost, last;
  const poll = setInterval(()=>{
    const w=window.tiler.windows().find(w=>/chrom/i.test(w.appId));
    if (w && !mounted) mounted=elapsed();
    if (w && /YouTube/i.test(w.title) && !titled) titled=elapsed();
    if (!w && mounted && !lost) lost=elapsed();
  },250);
  const sample = async () => {
    const output = await window.sh(`awk '
      /^MemAvailable:/ {print "available",$2}
      /^cpu / {print "total",$2+$3+$4+$5+$6+$7+$8; print "idle",$5+$6}
      /^oom_kill / {print "oom",$2}
      /eth0:/ {print "rx",$2}
    ' /proc/meminfo /proc/stat /proc/vmstat /proc/net/dev`,20000);
    const fields = Object.fromEntries([...output.matchAll(/^(available|total|idle|oom|rx) (\d+)$/gm)]
      .map(([,name,n])=>[name,Number(n)]));
    const {available,total,idle,oom,rx}=fields;
    if (![available,total,idle].every(Number.isFinite)) throw Error("Incomplete guest sample");
    const {cpus,net,jit}=window.vm.stats();
    const row={ms:elapsed(),boot:window.readyMs,cpus,dpr:devicePixelRatio,hidden:document.hidden,mounted,titled,lost,
      available,oom,rx,cpu:last && total>last.total ? Math.round(100*(1-(idle-last.idle)/(total-last.total))) : null,
      tcp:net?.tcpOpened,udp:net?.udpOpened,compile:Math.round(jit.compileMs),commits:window.gpuStat.commits};
    last={total,idle};
    panel.textContent=JSON.stringify(row).replace(',"oom"',',\n"rss"');
    console.log("WATCH "+JSON.stringify(row));
  };
  await window.detach("chromium https://www.youtube.com/watch?v="+video);
  const limit = params.get("soak")==="1" ? 1800000 : 180000;
  try {
    while (elapsed()<limit) {
      await sleep(5000);
      try { await sample(); } catch { console.warn("WATCH sample failed"); }
      if (lost) break;
    }
  } finally { clearInterval(poll); }
})();
