// Pure, trusted module. The caller chooses the execution environment.
export function createProject(){
  let files,index,revision=-1;
  function dispatch({op,version,entries,path,body,term}){
    if(op==="load"&&revision===-1&&version===0){
      files=new Map(entries);
      revision=0;
      return files.size;
    }
    if(op==="edit"&&typeof body==="string"&&version===revision+1&&files?.has(path)){
      files.set(path,body);
      index=undefined;
      return ++revision;
    }
    if(!files||version!==revision||!term||typeof term!=="string"||term.length>128)return null;
    if(op==="tokens"||op==="indexed"){
      if(op==="indexed"&&index)return index.filter(([key])=>key.startsWith(term)).slice(0,10);
      const counts=new Map();
      for(const text of files.values()){
        for(const token of text.match(/[A-Za-z_$][A-Za-z_$0-9]*/g)??[]){
          if(op==="indexed"||token.startsWith(term))counts.set(token,(counts.get(token)??0)+1);
        }
      }
      const sorted=[...counts].sort(([a,x],[b,y])=>y-x||(a<b?-1:a>b?1:0));
      if(op==="tokens")return sorted.slice(0,10);
      index=sorted;
      return index.filter(([key])=>key.startsWith(term)).slice(0,10);
    }
    if(op!=="find")return null;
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
  return dispatch;
}
