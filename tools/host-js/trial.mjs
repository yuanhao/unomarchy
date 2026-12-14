import {router,adaptiveTrial} from "./adaptive.mjs";
import {makeRows,search,fuzzy} from "./task.mjs";

async function guest(persistent,heavy,adaptive){
  const run=heavy?fuzzy:search;
  const output=document.getElementById("results");
  const post=async(path,data)=>{
    const r=await fetch("/"+path,{method:"POST",body:JSON.stringify(data)});
    if(!r.ok)throw Error("transport "+r.status);
    return r.json();
  };
  let ws;
  const query=data=>!ws?post("query",data):new Promise((resolve,reject)=>{
    if(ws.readyState!==WebSocket.OPEN)return reject(Error("socket unavailable"));
    const timer=setTimeout(()=>{ws.close();reject(Error("response timeout"))},adaptive?1800:10000);
    ws.onmessage=e=>{
      clearTimeout(timer);
      try{resolve(JSON.parse(e.data))}catch(e){reject(e)}
    };
    ws.onclose=()=>{clearTimeout(timer);reject(Error("socket closed"))};
    ws.send(JSON.stringify(data));
  });
  const measure=async f=>{
    const t=performance.now(),value=await f();
    return [performance.now()-t,value];
  };
  try{
    const connect=async()=>{
      if(ws)return;
      ws=new WebSocket("ws://127.0.0.1:8765/query");
      try{
        await new Promise((resolve,reject)=>{
          const timer=setTimeout(()=>reject(Error("connection timeout")),1800);
          ws.onopen=()=>{clearTimeout(timer);resolve()};
          ws.onerror=()=>{clearTimeout(timer);reject(Error("connection failed"))};
        });
      }catch(e){ws.close();throw e}
    };
    if(persistent&&!adaptive)await connect();
    if(adaptive){
      const report=await adaptiveTrial({heavy,run,output,
        query:async data=>{await connect();return query(data)},
        disconnect:async()=>{try{await connect()}catch{}ws?.close()}
      });
      return await post("report",report);
    }
    const runs=[];
    for(const size of [80,4000,16000]){
      const rows=makeRows(size);
      const call=(op,seed)=>query({op,size,seed,heavy,rows:op==="send"||op==="load"?rows:undefined});
      const [loadMs,ok]=await measure(()=>call("load",0));
      if(ok!==true)throw Error("preload failed");
      const samples=[];
      for(let seed=0;seed<=6;seed++){
        const trial={seed};
        const [pingMs,pong]=await measure(()=>call("ping",seed));
        if(!pong)throw Error("ping failed");
        trial.pingMs=pingMs;
        const modes=["guest","send","cached"];
        const outputs=[];
        for(let i=0;i<3;i++){
          const mode=modes[(seed+i)%3];
          const [ms,value]=await measure(async()=>{
            const begin=performance.now();
            const found=mode==="guest"?run(rows,seed):await call(mode,seed);
            trial[mode+"ComputeMs"]=performance.now()-begin;
            if(!Array.isArray(found)||found.length!==40)throw Error("missing rows");
            const nodes=found.map(text=>{
              const item=document.createElement("li");item.textContent=text;return item;
            });
            output.replaceChildren(...nodes);
            if(output.offsetHeight<1)throw Error("layout failed");
            return found;
          });
          trial[mode+"Ms"]=ms;
          outputs.push(JSON.stringify(value));
        }
        if(new Set(outputs).size!==1)throw Error("output mismatch");
        if(seed)samples.push(trial);
      }
      runs.push({size,loadMs,samples});
    }
    ws?.close();
    await post("report",{runs});
  }catch(e){await post("report",{error:String(e).slice(0,160)})}
}
export const server=String.raw`
import socket,struct,hashlib,base64
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from threading import Lock
link=socket.socket(socket.AF_VSOCK,socket.SOCK_STREAM)
link.settimeout(20)
link.connect((2,5070))
reader=link.makefile("rb")
lock=Lock()
def compute(data):
    with lock:
        link.sendall(struct.pack(">I",len(data))+data)
        length=struct.unpack(">I",reader.read(4))[0]
        return reader.read(length)
class Handler(BaseHTTPRequestHandler):
    def websocket(self):
        if self.headers.get("Origin")!="http://127.0.0.1:8765":return self.send_error(403)
        key=self.headers["Sec-WebSocket-Key"]+"258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
        accept=base64.b64encode(hashlib.sha1(key.encode()).digest())
        self.wfile.write(b"HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Accept: "+accept+b"\r\n\r\n")
        data=bytearray()
        while True:
            header=self.rfile.read(2)
            if len(header)!=2:return
            op,masked=header
            if op&15==8:
                self.wfile.write(bytes([136,0]))
                return
            if not (masked&128) or (op&15) not in (0,1):return
            size=masked&127
            if size>=126:size=int.from_bytes(self.rfile.read(2 if size==126 else 8),"big")
            if len(data)+size>1048576:return
            mask=self.rfile.read(4)
            chunk=bytearray(self.rfile.read(size))
            for i,k in enumerate(mask):
                chunk[i::4]=chunk[i::4].translate(bytes(x^k for x in range(256)))
            data.extend(chunk)
            if op&128:
                reply=compute(data)
                data.clear()
                n=len(reply)
                self.wfile.write((bytes([129,n]) if n<126 else struct.pack(">BBH",129,126,n))+reply)

    def answer(self,mime,data):
        self.send_response(200)
        self.send_header("Content-Type",mime)
        self.send_header("Content-Length",str(len(data)))
        self.end_headers()
        self.wfile.write(data)
    def do_GET(self):
        if self.path=="/query" and self.headers.get("Upgrade","").lower()=="websocket":return self.websocket()
        if self.path!="/":return self.send_error(404)
        self.answer("text/html; charset=utf-8",Path("index.html").read_bytes())
    def do_POST(self):
        n=int(self.headers.get("Content-Length","0"))
        if not 0<n<=1048576:return self.send_error(400)
        data=self.rfile.read(n)
        if self.path=="/report":
            Path("tmp-report").write_bytes(data)
            Path("tmp-report").rename("report")
            return self.answer("application/json",b"true")
        if self.path!="/query":return self.send_error(404)
        self.answer("application/json",compute(data))
httpd=ThreadingHTTPServer(("127.0.0.1",8765),Handler)
Path("ready").touch()
httpd.serve_forever()
`;
export async function serve(conn,worker){
  const writer=conn.writable.getWriter();
  const readable=conn.readable.getReader();
  let pending=new Uint8Array();
  const decoder=new TextDecoder(),encoder=new TextEncoder();
  // One persistent connection, one outstanding request at a time.
  for(;;){
    const {value,done}=await readable.read();
    if(done)return;
    const merged=new Uint8Array(pending.length+value.length);
    merged.set(pending);merged.set(value,pending.length);pending=merged;
    while(pending.length>=4){
      const size=new DataView(pending.buffer,pending.byteOffset).getUint32(0);
      if(!size||size>1048576)throw Error("Invalid request length");
      if(pending.length<4+size)break;
      const request=decoder.decode(pending.subarray(4,4+size));
      pending=pending.subarray(4+size);
      const response=await new Promise(resolve=>{
        if(worker.once)worker.once("message",resolve);
        else worker.addEventListener("message",e=>resolve(e.data),{once:true});
        worker.postMessage(request);
      });
      const data=encoder.encode(response),packet=new Uint8Array(4+data.length);
      new DataView(packet.buffer).setUint32(0,data.length);packet.set(data,4);
      await writer.write(packet);
    }
  }
}

export async function trial({createKernel,distro,Worker,app="chromium",mounts,createHeadless,persistent=true,heavy=false,adaptive=false}){
  if(adaptive&&!persistent)throw Error("Adaptive benchmark requires a persistent socket");
  const worker=new Worker(new URL("./worker.mjs",import.meta.url),{type:"module"});
  let vm,wl,stopped=false;
  try{
    vm=await createKernel({worker:true,cpus:4,shm:true,memoryMiB:2048,distro,mounts});
    const sh=async(cmd,input)=>{
      const r=await vm.exec("bash",["-ec","cd /tmp; export XDG_RUNTIME_DIR=/tmp/xdg WAYLAND_DISPLAY=wayland-0; "+cmd],{input,signal:AbortSignal.timeout(180000)});
      if(r.exitCode!==0)throw Error(String(r.stderr).slice(-480));
      return String(r.stdout);
    };
    let failed;
    const failure=new Promise((_,reject)=>{failed=reject});
    let bridge;
    const workerFailed=e=>{
      if(!adaptive)failed(Error(e.message));
      else bridge?.close();
    };
    if(worker.on)worker.on("error",workerFailed);
    else worker.addEventListener("error",workerFailed);
    const main=async()=>{
      vm.vsock.listen(5070,conn=>{
        bridge=conn;
        serve(conn,worker).catch(e=>{if(!stopped)workerFailed(e)});
      });
      await sh("mkdir -m700 xdg;cat >index.html",'<meta charset=utf-8><ol id="results"></ol><script>'+makeRows+';'+search+';'+fuzzy+';'+router+';'+adaptiveTrial+';('+guest+')('+persistent+','+heavy+','+adaptive+')</script>');
      await sh("cat >gate.py",server);
      let launch="chromium --headless=new --disable-background-networking --disable-gpu --password-store=basic --user-data-dir=/tmp/test-profile";
      if(app==="ladybird"){
        wl=await createHeadless({link:vm.vsock.listen(1023),width:1024,height:768,decorations:"server",
          buffers:{open:h=>vm.shm.openId(h.id),view(f,off,len){return f.inPlace?f.views(off,len):null},
            read:async(f,off,dst)=>dst.set(await f.read(off,dst.length)),close:f=>void f.close()}});
        await sh("sudo -n tar -xf /mnt/lab/payload.tar -C / --no-same-owner;sudo -n ldconfig;/usr/lib/kw/bin/wland true >/tmp/wl.log 2>&1");
        launch="QT_QPA_PLATFORM=wayland dbus-run-session -- ladybird --new-window --private";
      }
      const result=JSON.parse(await sh(`python3 gate.py </dev/null >gate.log 2>&1 &
pid=$!
until test -e ready;do kill -0 $pid 2>/dev/null || { tail -c 410 gate.log >&2;exit 1; };sleep .1;done
${launch} http://127.0.0.1:8765/ </dev/null >app.log 2>&1 &
for i in {1..1000}; do test -s report && break;sleep .1;done
if ! test -s report;then tail -c 130 app.log >&2;tail -c 290 gate.log >&2;exit 1;fi
cat report`));
      if(result.error||result.runs?.length!==3||result.runs.some(r=>r.samples.length!==(adaptive?9:6)))throw Error(result.error||"Incomplete guest data");
      return {app,persistent,heavy,adaptive,...result};
    };
    return await Promise.race([main(),failure]);
  }finally{stopped=true;wl?.dispose();await worker.terminate();await vm?.stop()}
}
