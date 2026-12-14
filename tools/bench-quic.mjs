// Run in a dedicated Node process. Only the ephemeral HTTPS fixture is reachable.
import { createKernel } from "unkernel/node";
import { createServer } from "node:https";
import { execFileSync } from "node:child_process";
import { X509Certificate, createHash, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { once } from "node:events";
import { createRelay } from "../relay/relay.mjs";
import { NodeTCPSocket } from "../node_modules/@mercuryworkshop/wisp-js/src/server/net.mjs";
import { server as wisp } from "@mercuryworkshop/wisp-js/server";

const dir = mkdtempSync(resolve(tmpdir(),"uno-quic-"));
const loopback = "127.0.0.1";
const origin = "https://"+randomUUID()+".test";
const {server} = createRelay({origins:[origin]});
let vm, fixture, counts;
try {
  execFileSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-days","1","-subj","/CN=quic.test",
    "-keyout",dir+"/key","-out",dir+"/cert"],{stdio:"pipe"});
  const cert = readFileSync(dir+"/cert");
  const pin = createHash("sha256").update(new X509Certificate(cert).publicKey.export({format:"der",type:"spki"})).digest("base64");
  const media=process.argv.includes("--media") && (await import("./media-fixture.mjs")).mediaFixture(dir);
  fixture = createServer({cert,key:readFileSync(dir+"/key")},(req,res)=>{
    if (media) return media.serve(req,res);
    res.setHeader("Alt-Svc",'h3=":443"; ma=600');
    res.setHeader("Cache-Control","no-store");
    res.setHeader("Connection","close");
    if (req.url === "/") {
      res.setHeader("Content-Type","text/html");
      res.end('<title>START</title><script>window.t=performance.now()</script>'+
        Array.from({length:6},(_,i)=>'<script src="/'+i+'.js"></script>').join("")+
        '<script>document.title="DONE"+window.n+"-"+Math.round(performance.now()-window.t)</script>');
    } else if (/^\/[0-5]\.js$/.test(req.url)) {
      counts.scripts++;
      res.setHeader("Content-Type","application/javascript");
      res.end('window.n=(window.n||0)+1');
    } else { res.writeHead(204); res.end(); }
  });
  fixture.listen(0,loopback);
  await once(fixture,"listening");
  // An IP token so Wisp needs no external DNS. Never connect to that IP.
  const token = "1.1.1.1";
  wisp.options.hostname_whitelist = [/^1\.1\.1\.1$/];
  const connect = NodeTCPSocket.prototype.connect;
  NodeTCPSocket.prototype.connect = function() {
    if (this.hostname !== token || this.port !== 443) throw Error("Unexpected destination");
    this.port = fixture.address().port;
    return connect.call(this,loopback);
  };
  if (wisp.options.allow_udp_streams) throw Error("Requires TCP-only relay");
  const create = wisp.ServerConnection.prototype.create_stream;
  wisp.ServerConnection.prototype.create_stream = function(id,type,host,port) {
    if (host === token && port === 443) counts[type === 2 ? "udp" : "tcp"]++;
    return create.call(this,id,type,host,port);
  };
  server.listen(0,loopback);
  await once(server,"listening");
  vm = await createKernel({distro:resolve("arch-next.erofs"),worker:true,shm:true,cpus:4,memoryMiB:2048,
    net:{kind:"net",backend:{kind:"wisp",servers:"ws://127.0.0.1:"+server.address().port+"/",headers:{Origin:origin}}}});
  async function sh(cmd) {
    const r=await vm.exec("bash",["-c","export XDG_RUNTIME_DIR=/tmp/xdg; "+cmd],{signal:AbortSignal.timeout(90000)});
    if (r.exitCode) throw Error(String(r.stderr).slice(-600));
    return String(r.stdout);
  }
  await sh("mkdir -m700 /tmp/xdg; sed -i '/^--password-store=/d' ~/.config/chromium-flags.conf; echo --password-store=basic >> ~/.config/chromium-flags.conf");
  if (media) {
    counts={tcp:0,udp:0};
    await sh("chromium --headless=new --disable-background-networking --user-data-dir=/tmp/media"+
      " --host-resolver-rules='MAP quic.test "+token+", MAP * ~NOTFOUND' --ignore-certificate-errors-spki-list="+pin+
      " https://quic.test/ </dev/null >/tmp/media.log 2>&1 &");
    const row=await Promise.race([media.result,new Promise((_,reject)=>
      setTimeout(()=>reject(Error("Media timeout")),210000).unref())]);
    if(row.state!=="ended" || row.played<119900 || row.requests!==30 || row.frames<=row.drops)
      throw Error("Incomplete media trial");
  } else {
    const config = readFileSync(new URL("../site/guest-fast.sh",import.meta.url),"utf8")
      .match(/^if [^\n]*UNOMARCHY_TCP_ONLY.*?^fi$/ms);
    if (!config || !config[0].startsWith('if [ "${UNOMARCHY_TCP_ONLY')) throw Error("Guest config changed");
    const useConfig = process.argv.includes("--config");
    await sh("cp ~/.config/chromium-flags.conf /tmp/original-flags");
    let trial=0;
    const modes = ["stock","off","off","stock","stock","off"];
    for (const mode of useConfig ? modes.reverse() : modes) {
      if (useConfig) await sh("cp /tmp/original-flags ~/.config/chromium-flags.conf; UNOMARCHY_TCP_ONLY="+(mode==="off"?1:0)+"\n"+config[0]);
      counts={tcp:0,udp:0,scripts:0};
      const t=performance.now();
      const dom=await sh("chromium --headless=new --disable-background-networking --user-data-dir=/tmp/q"+(++trial)+
        " --host-resolver-rules='MAP quic.test "+token+", MAP * ~NOTFOUND' --ignore-certificate-errors-spki-list="+pin+
        (!useConfig && mode==="off" ? " --disable-quic":"")+" --dump-dom https://quic.test/");
      const ms=Math.round(performance.now()-t);
      const match=dom.match(/<title>DONE6-(\d+)<\/title>/);
      if (!match || counts.scripts!==6) throw Error(JSON.stringify({counts,title:dom.match(/<title>(.*?)<\/title>/)?.[1],error:dom.match(/ERR_[A-Z_]+/)?.[0]}));
      console.log(JSON.stringify({trial,mode,...counts,ms,pageMs:Number(match[1])}));
    }
  }
} finally {
  vm?.stop();
  server.close();
  fixture?.close();
  rmSync(dir,{recursive:true,force:true});
}
