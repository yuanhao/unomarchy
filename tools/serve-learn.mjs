// Pair a built Learn preview with the local site on distinct loopback origins.
// Production URLs and CSP in the actual deployment remain fixed.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import worker from "../deploy/learn/build/preview/worker.mjs";

const types = {jpg:"image/jpeg",js:"text/javascript",svg:"image/svg+xml",css:"text/css",woff2:"font/woff2"};
const env = {ASSETS:{async fetch(req) {
  // The Worker only forwards the public asset paths.
  const path = new URL(req.url).pathname;
  const bytes = await readFile(new URL("../deploy/learn/build/preview/public"+path,import.meta.url));
  return new Response(bytes,{headers:{"content-type":types[path.split(".").at(-1)]}});
}}};

export async function startLearn({port=29631,primaryPort=29630,image="arch.erofs"}={}) {
  if (!Number.isInteger(primaryPort) || primaryPort < 1 || primaryPort > 65535) throw Error("Invalid primary port");
  const main = "http://127.0.0.1:" + primaryPort;
  const local = text => text.replaceAll("https://unomarchy.com",main);
  const primary = spawn(process.execPath, ["serve.mjs"], {
    cwd:new URL("../",import.meta.url), stdio:["ignore","pipe","inherit"],
    env:{ ...process.env,PORT:primaryPort,IMAGE:image }
  });
  const server = createServer(async (req,res)=>{
    try {
      if (!["localhost","127.0.0.1"].some(h=>req.headers.host===h+":"+server.address().port))
        return res.writeHead(403).end();
      const url = new URL(req.url,"http://"+req.headers.host);
      if (url.host !== req.headers.host || !["GET","HEAD"].includes(req.method)) return res.writeHead(400).end();
      url.searchParams.set("track","0");
      const r = await worker.fetch(new Request(url,{method:req.method}),env);
      const headers = Object.fromEntries(r.headers);
      for(const field of ["content-security-policy","location"]) if (headers[field]) headers[field]=local(headers[field]);
      res.writeHead(r.status,headers);
      res.end(headers["content-type"]?.startsWith("text/html") ? local(await r.text()) : Buffer.from(await r.arrayBuffer()));
    } catch { res.writeHead(500).end("Preview unavailable"); }
  });
  const close=()=>{server.close();server.closeAllConnections();primary.kill();};
  try {
    await Promise.race([once(primary.stdout,"data"),once(primary,"exit").then(()=>{throw Error("Primary site failed to start");})]);
    server.listen(port,"127.0.0.1");
    await once(server,"listening");
    primary.once("exit",()=>server.close());
    return {url:"http://localhost:"+server.address().port+"/",close};
  } catch(e) {close();throw e;}
}
if (process.argv[1]===fileURLToPath(import.meta.url)) {
  const {url,close}=await startLearn({port:Number(process.env.LEARN_PORT||29631),
    primaryPort:Number(process.env.PORT||29630),image:process.env.IMAGE});
  process.once("SIGTERM",close);
  process.once("SIGINT",close);
  console.log("Unomarchy Learn preview at "+url);
}
