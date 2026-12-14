// Expose exactly the selected executable blobs. No host paths, directories or writes.
export const agents={
  claude:[327739136,"da5e5a2b886c5d1322ceaeb7f187007f7fb43bed5420e570d8de7f136d2f9efb","2.1.346"],
  codex:[296758304,"8258eb0e4ebc1e36afd199f9f043b3b7c81fd3bbd164f497838d5a3c0566c8a5","0.177.4"],
  pi:[123587576,"41a90a4792ad5088822f1ee4bff60241ca9903a28aaf4266456c6d6c2484c854","1.8.0"],
  opencode:[212651000,"0dc19cfbfaa07fbde5a8b574aab2319e898e2215a138618d7a7bd41ae7dee567","1.19.6"]
};
export function agentFiles(entries){
  const files=new Map();
  for(const [name,file] of entries){
    if(!Object.hasOwn(agents,name)||files.has("/"+name)||!(file instanceof Blob)) throw Error("Unexpected agent file");
    files.set("/"+name,file);
  }
  // Pi reads its version beside the executable and falls back to 0.0.0 without it.
  if(files.has("/pi")) files.set("/package.json",new Blob([JSON.stringify({
    name:"@earendil-works/pi-coding-agent",version:agents.pi[2],piConfig:{configDir:".pi"}
  })]));
  if(!files.size) throw Error("No agent files");
  function lookup(path){
    if(!files.has(path)) throw Object.assign(Error("Unknown file"),{code:"ENOENT"});
    return files.get(path);
  }
  const stats={bytes:0,reads:0};
  const fs={
    getattr(path){
      return path==="/"?{type:"dir",mode:0o555}:{type:"file",mode:0o555,size:lookup(path).size};
    },
    readdir(path){
      if(path!=="/") throw Object.assign(Error("Not a directory"),{code:"ENOTDIR"});
      return Array.from(files.keys(),p=>({name:p.slice(1),type:"file"}));
    },
    open(path){
      const file=lookup(path);
      return {async read(offset,length){
        if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(length)||length<0) throw Error("Bad range");
        const chunk=new Uint8Array(await file.slice(offset,offset+length).arrayBuffer());
        stats.reads++;
        stats.bytes+=chunk.byteLength;
        return chunk;
      }};
    }
  };
  return {fs,stats};
}
