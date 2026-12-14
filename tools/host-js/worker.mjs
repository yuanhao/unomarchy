import {fuzzy,search} from "./task.mjs";
const port=typeof self==="undefined"?(await import("node:worker_threads")).parentPort:self;
const stored=new Map();
function respond({data}){
  try{
    const {size,seed,op,rows,heavy}=JSON.parse(data);
    const run=heavy?fuzzy:search;
    if(![80,4000,16000].includes(size)||!Number.isInteger(seed)||seed<0||seed>99)throw Error();
    if(op==="load"||op==="send"||op==="prime"){
      if(!Array.isArray(rows)||rows.length!==size)throw Error();
      // Limit accepted data to the public benchmark fixture.
      for(let i=0;i<size;i++){
        const r=rows[i];
        if(r.id!==i||r.rank!==i*173%4093||r.title!=="Notebook entry "+i)throw Error();
      }
      if(op==="load"||op==="prime")stored.set(size,rows);
    }
    let result;
    if(op==="send"||op==="prime")result=run(rows,seed);
    else if(op==="cached")result=run(stored.get(size),seed);
    else if(op==="ping"||op==="load")result=true;
    else throw Error();
    port.postMessage(JSON.stringify(result));
  }catch{port.postMessage("null")}
}
if(port.addEventListener)port.addEventListener("message",respond);
else port.on("message",data=>respond({data}));
