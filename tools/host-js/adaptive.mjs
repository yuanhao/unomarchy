// One router per immutable dataset and operation. The caller serializes queries.
// Use observations from this path only. Never time the other modes to decide.
export function router(local,remote,probe,deadline=2000,clock=()=>performance.now()){
  let cost=[],ready=false,disabled=false,slow=0,pingMs;
  return async seed=>{
    const start=clock();
    const estimate=cost.length?Math.min(...cost):0;
    // Empirical floor for this lab, not a universal browser threshold.
    if(!disabled && cost.length>=2 && estimate>75 && pingMs===undefined){
      try{pingMs=await probe()}catch{disabled=true}
    }
    if(!disabled && Number.isFinite(pingMs) && estimate>Math.max(75,pingMs*2.5)){
      let timer;
      try{
        const result=await Promise.race([
          remote(ready?"cached":"prime",seed),
          new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("timeout")),deadline)})
        ]);
        if(!Array.isArray(result)||result.length!==40||!result.every(s=>typeof s==="string"&&s.length<128))
          throw Error("invalid worker reply");
        const mode=ready?"cached":"prime";
        if(ready){
          slow=clock()-start>estimate?slow+1:0;
          if(slow>=2)disabled=true;
        }
        ready=true;
        return {result,mode};
      }catch{
        disabled=true;
        return {result:local(seed),mode:"fallback"};
      }finally{clearTimeout(timer)}
    }
    const result=local(seed);
    cost.push(clock()-start);
    if(cost.length>4)cost.shift();
    return {result,mode:"local"};
  };
}

export async function adaptiveTrial({heavy,query,run,output,disconnect}){
  const runs=[];
  let pingMs,setupMs=0;
  let probePromise;
  const probe=()=>probePromise??=(async()=>{
    const start=performance.now();
    try{
      // The first exchange includes lazy socket setup. Charge both exchanges
      // to the current query, but estimate recurring latency with the second.
      for(let i=0;i<2;i++){
        const t=performance.now();
        if(await query({op:"ping",size:80,seed:0,heavy})!==true)throw Error("ping");
        pingMs=performance.now()-t;
      }
      return pingMs;
    }finally{setupMs=performance.now()-start}
  })();
  const modes=["rebuild","reuse","auto"];
  for(const size of [80,4000,16000]){
    const rows=makeRows(size);
    const local=seed=>run(rows,seed);
    const remote=(op,seed)=>query({op,size,seed,heavy,rows:op==="prime"?rows:undefined});
    const choose=router(local,remote,probe);
    const samples=[];
    const lists=modes.map(()=>output.appendChild(document.createElement("li")).appendChild(document.createElement("ol")));
    // Give each list the same initial state. This unmeasured reference page
    // warms guest code but does not prime the host or train the router.
    const initial=local(0);
    for(const list of lists){
      list.replaceChildren(...initial.map(text=>{
        const item=document.createElement("li");item.textContent=text;return item;
      }));
      if(!list.offsetHeight)throw Error("warmup failed");
    }
    for(let seed=1;seed<=9;seed++){
      const sample={seed},answers=[];
      for(let j=0;j<3;j++){
        const idx=(j+seed)%3;
        const name=modes[idx],list=lists[idx];
        const start=performance.now();
        const {result,mode}=name==="auto"?await choose(seed):{result:local(seed)};
        const computed=performance.now();
        if(mode)sample.route=mode;
        if(name==="rebuild"||!list.firstChild){
          list.replaceChildren(...result.map(text=>{
            const li=document.createElement("li");li.textContent=text;return li;
          }));
        }else{
          let li=list.firstChild;
          for(const text of result){
            if(li.firstChild.data!==text)li.firstChild.data=text;
            li=li.nextSibling;
          }
        }
        // One layout read after all writes in every mode.
        if(list.offsetHeight<1)throw Error("missing layout");
        sample[name]=performance.now()-start;
        sample[name+"Compute"]=computed-start;
        answers.push(JSON.stringify(Array.from(list.children,li=>li.textContent)));
      }
      if(new Set(answers).size!==1||JSON.parse(answers[0]).length!==40)throw Error("rendered list mismatch");
      samples.push(sample);
    }
    runs.push({size,samples});
    output.replaceChildren();
  }
  // An actual disconnected transport, with a forced routing decision only for
  // this correctness check. It never contributes to the timings.
  const rows=makeRows(80);
  await disconnect();
  const local=()=>run(rows,1);
  let tick=0;
  const forced=router(local,()=>query({op:"ping",size:80,seed:1,heavy}),()=>0,2000,()=>tick+=100);
  await forced(1);await forced(1);
  const reply=await forced(1);
  if(reply.mode!=="fallback"||JSON.stringify(reply.result)!==JSON.stringify(local()))throw Error("fallback failed");
  return {runs,setupMs,pingMs,disconnected:true};
}
