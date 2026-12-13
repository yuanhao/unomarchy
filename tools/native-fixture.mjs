// Loopback-only cross-origin fixture. Serve the desktop on a different port.
import { createServer } from "node:http";
import { fixture } from "./browser-workload.mjs";
const html = fixture.replace('document.title="UNO_READY";', `
  const panel = document.createElement('pre');
  panel.style='position:fixed;top:10px;left:10px;right:10px;padding:20px;background:#142034;color:white;white-space:pre-wrap';
  panel.textContent='READY '+JSON.stringify(result);
  document.body.append(panel);
  addEventListener('keydown',()=>requestAnimationFrame(()=>requestAnimationFrame(()=>panel.textContent=document.title)),{once:true});
  document.title="UNO_READY";`);
createServer((req,res)=>{
  res.setHeader("Content-Type","text/html; charset=utf-8");
  res.setHeader("Cache-Control","no-store");
  if (req.url === "/blocked") res.setHeader("Content-Security-Policy","frame-ancestors 'none'");
  res.end(html);
}).listen(19042,"127.0.0.1",()=>console.log("http://127.0.0.1:19042/"));
