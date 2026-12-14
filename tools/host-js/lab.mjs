import {trial} from "./trial.mjs";
const el=s=>document.querySelector(s);
const median=a=>{a.sort((x,y)=>x-y);return (a[2]+a[3])/2};
el("#run").onclick=async()=>{
  el("#run").disabled=el("#ws").disabled=el("#fuzzy").disabled=true;
  el("tbody").replaceChildren();
  el("pre").textContent="";
  el("#status").textContent="Booting Linux, starting Chromium and checking the three execution paths…";
  try{
    const {createKernel}=await import("/vendor/unkernel/web.mjs");
    const result=await trial({createKernel,distro:new URL("/arch-next.erofs",location.href).href,Worker,heavy:el("#fuzzy").checked,persistent:el("#ws").checked});
    el("pre").textContent=JSON.stringify(result,null,2);
    for(const {size,loadMs,samples} of result.runs){
      const tr=el("tbody").insertRow();
      const [guest,send,cached,ping]=["guestMs","sendMs","cachedMs","pingMs"].map(k=>median(samples.map(s=>s[k])));
      for(const value of [size.toLocaleString(),...[guest,send,cached,loadMs,ping].map(x=>x.toFixed(1)),(guest/cached).toFixed(2)+"×"])
        tr.insertCell().textContent=value;
    }
    el("#status").textContent="All 18 timed queries returned identical results across all three paths.";
  }catch(e){el("#status").textContent="Test stopped. "+e.message.slice(0,320)}
  finally{el("#run").disabled=el("#ws").disabled=el("#fuzzy").disabled=false}
};
