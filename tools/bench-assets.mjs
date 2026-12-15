import {createKernel} from "unkernel/node";
import {resolve} from "node:path";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {readFonts,readWallpaper} from "../site/fast-runtime.mjs";
const script=readFileSync(new URL("../site/fast.mjs",import.meta.url),"utf8");
const fonts=name=>JSON.parse(script.match(new RegExp("const "+name+" = (\\[.*?\\]);"))[1]).map(row=>row[2]);
const vm=await createKernel({worker:true,shm:true,cpus:4,memoryMiB:2048,distro:resolve("arch-next.erofs")});
async function shell(cmd){
  const r=await vm.exec("bash",["-ec",cmd],{maxBuffer:96*1048576,signal:AbortSignal.timeout(120000)});
  if(r.exitCode!==0)throw Error(String(r.stderr));
  return r.stdout;
}
const old=text=>Uint8Array.from(atob(text),c=>c.charCodeAt(0));
async function baseline(paths){
  if(!paths)return [old((await shell('f=$(readlink -f ~/.local/state/omarchy/current/background); [ -f "$f" ] && [ $(stat -c %s "$f") -lt 30000000 ] && base64 -w0 "$f"')).trim())];
  const text=await shell(`for f in ${paths.map(p=>"'"+p+"'").join(" ")}; do f=$(eval echo "$f"); echo "@@"; [ -r "$f" ] && base64 -w0 "$f"; echo; done`);
  return text.split("@@\n").slice(1).map(s=>s.trim()?old(s.trim()):null);
}
async function direct(paths){
  if(!paths)return [await readWallpaper(vm)];
  const data=await readFonts(vm,paths);
  return paths.map(p=>data[p]);
}
const reverse=process.argv.includes("--reverse");
try{
  await shell('mkdir -p ~/.local/state/omarchy/current; head -c 4194304 /dev/zero >/tmp/asset; ln -sfn /tmp/asset ~/.local/state/omarchy/current/background');
  for(const [name,paths] of Object.entries({primary:fonts("FONTS"),additional:fonts("MORE_FONTS"),wallpaper:null})){
    let reference;
    for(let pair=0;pair<5;pair++)for(const raw of ((pair%2===0)!==reverse?[false,true]:[true,false])){
      const start=performance.now();
      const data=await (raw?direct:baseline)(paths);
      const ms=+(performance.now()-start).toFixed(2);
      if(data.length!==(paths?.length??1)||!data.some(b=>b?.length))throw Error("Missing "+name+" asset "+data.map(b=>b?.length));
      const digest=data.map(b=>!b?"missing":createHash("sha256").update(b).digest("hex")).join();
      reference??=digest;
      if(digest!==reference)throw Error("Changed "+name);
      console.log(JSON.stringify({name,pair,raw,reverse,sizes:data.map(b=>b?.length??null),ms}));
    }
  }
}finally{await vm.stop()}
