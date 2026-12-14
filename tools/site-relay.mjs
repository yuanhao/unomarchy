// Dedicated benchmark process only. Wisp handles guest TCP. When the environment
// requires an HTTP CONNECT proxy, the proxy owns DNS and destination policy.
import {createRelay} from "../relay/relay.mjs";
import {server as wisp} from "@mercuryworkshop/wisp-js/server";
import {NodeTCPSocket} from "../node_modules/@mercuryworkshop/wisp-js/src/server/net.mjs";
import {request} from "node:http";
import {randomUUID} from "node:crypto";
import {once} from "node:events";
const extra=/^(youtube\.com|1fcf9ayyat-[123]\.algolianet\.com|1fcf9ayyat-dsn\.algolia\.net|[a-z0-9-]+\.c\.youtube\.com|www\.google\.com|thumb\.wikimedia\.org|raw\.githubusercontent\.com|viewscreen\.githubusercontent\.com)$/;
const baseline=/^(todomvc\.com|github\.com|github\.githubassets\.com|avatars\.githubusercontent\.com|en\.wikipedia\.org|upload\.wikimedia\.org|meta\.wikimedia\.org|www\.youtube\.com|consent\.youtube\.com|accounts\.google\.com|i\.ytimg\.com|yt3\.ggpht\.com|www\.gstatic\.com|fonts\.gstatic\.com|fonts\.googleapis\.com|react\.dev|[a-z0-9-]+\.googlevideo\.com)$/;
export async function siteRelay(){
  const expanded=process.argv.includes("--expanded");
  const allow=host=>baseline.test(host)||(expanded&&extra.test(host));
  const origin="https://"+randomUUID()+".test";
  const {server}=createRelay({origins:[origin]});
  const proxy=process.env.HTTPS_PROXY && new URL(process.env.HTTPS_PROXY);
  if(proxy && (proxy.protocol!=="http:"||proxy.username))throw Error("Requires an unauthenticated HTTP proxy");
  const stats={proxy:!!proxy,requested:{},connected:{},blocked:0};
  const add=(map,h)=>map[h]=(map[h]||0)+1;
  const create=wisp.ServerConnection.prototype.create_stream;
  wisp.ServerConnection.prototype.create_stream=function(id,type,host,port){
    if(type!==1||port!==443||!allow(host)){
      stats.blocked++;console.error("Out of scope",type,host,port);
      return create.call(this,id,type,"192.0.2.1",port);
    }
    add(stats.requested,host);
    if(!proxy)return create.call(this,id,type,host,port);
    // Wisp normally resolves before constructing a stream. Use a numeric
    // placeholder solely for that lookup. No socket ever connects to it.
    this.TCPSocket=class extends NodeTCPSocket{
      async connect(){
        const req=request({hostname:proxy.hostname,port:proxy.port||80,method:"CONNECT",agent:false,
          path:host+":443",headers:{Host:host+":443"}});
        req.setTimeout(15000,()=>req.destroy(Error("Proxy timeout")));
        req.end();
        const [response,socket,head]=await once(req,"connect");
        if(response.statusCode!==200){socket.destroy();throw Error("Proxy "+response.statusCode)}
        add(stats.connected,host);
        this.connected=true;
        this.socket=socket;
        socket.setTimeout(0);
        socket.on("error",()=>socket.destroy());
        socket.on("close",()=>this.data_queue.close());
        if(head.length)this.data_queue.put(head);
        socket.on("data",data=>this.data_queue.put(data));
      }
    };
    return create.call(this,id,type,"1.1.1.1",port);
  };
  wisp.options.hostname_whitelist=proxy?[/^1\.1\.1\.1$/]:expanded?[baseline,extra]:[baseline];
  wisp.options.port_whitelist=[443];
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  return {server,stats,net:{kind:"net",backend:{kind:"wisp",servers:"ws://127.0.0.1:"+server.address().port+"/",headers:{Origin:origin}}}};
}
