import {parentPort} from "node:worker_threads";

// One short-lived worker per trial. No filesystem or script execution requests.
let files,revision=-1;
function dispatch({op,version,entries,path,body,term}){
  if(op==="load"&&revision===-1&&version===0){
    files=new Map(entries);
    revision=0;
    return files.size;
  }
  if(op==="edit"&&version===revision+1&&files?.has(path)){
    files.set(path,body);
    return ++revision;
  }
  if(op!=="find"||version!==revision||!term||typeof term!=="string")return null;
  const hits=[];
  for(const [name,text] of files){
    let pos=0,line=1;
    while(true){
      const hit=text.indexOf(term,pos);
      if(hit===-1)break;
      for(let i=pos;i<hit;i++)if(text.charCodeAt(i)===10)line++;
      hits.push([name,line]);
      const end=text.indexOf("\n",hit);
      if(end===-1)break;
      pos=end+1;
      line++;
    }
  }
  return hits;
}
parentPort.on("message",raw=>parentPort.postMessage(JSON.stringify(dispatch(JSON.parse(raw)))));
