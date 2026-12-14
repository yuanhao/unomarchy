import {trial} from "./trial.mjs";
const el=s=>document.querySelector(s);
const median=a=>{a.sort((x,y)=>x-y);return (a[2]+a[3])/2};
const sum=(samples,k)=>samples.reduce((total,row)=>total+row[k],0);
const controls=document.querySelectorAll("button,input");
const fixed=el("thead").innerHTML;
el("#auto").onclick=()=>run(true);
el("#run").onclick=()=>run(false);
async function run(adaptive){
  controls.forEach(c=>c.disabled=true);
  el("section").hidden=true;
  el("tbody").replaceChildren();
  el("pre").textContent="";
  el("#status").textContent="Booting Linux, starting Chromium and checking the three execution paths…";
  el("#note").textContent=adaptive
    ?"Total milliseconds for nine queries, including the first cache transfer. Rebuild replaces 40 rows. Reuse updates their text in place. Adaptive reuses the rows and chooses local or host execution. A ratio above 1 favors adaptive."
    :el("#fixed").content.textContent;
  el("thead").innerHTML=adaptive
    ?"<tr><th>Rows</th><th>Rebuild</th><th>Reuse</th><th>Adaptive</th><th>Host queries</th><th>Reuse ÷ adaptive</th></tr>"
    :fixed;
  try{
    const {createKernel}=await import("/vendor/unkernel/web.mjs");
    const result=await trial({createKernel,distro:new URL("/arch-next.erofs",location.href).href,Worker,
      heavy:el("#fuzzy").checked,persistent:adaptive||el("#ws").checked,adaptive});
    el("pre").textContent=JSON.stringify(result,null,2);
    for(const {size,loadMs,samples} of result.runs){
      const tr=el("tbody").insertRow();
      const values=[size.toLocaleString()];
      if(adaptive){
        const [rebuild,reuse,auto]=["rebuild","reuse","auto"].map(k=>sum(samples,k));
        const count=samples.filter(s=>["prime","cached"].includes(s.route)).length;
        values.push(...[rebuild,reuse,auto].map(Math.round),count+" / 9",(reuse/auto).toFixed(2)+"×");
      }else{
        const [guest,send,cached,ping]=["guestMs","sendMs","cachedMs","pingMs"].map(k=>median(samples.map(s=>s[k])));
        values.push(...[guest,send,cached,loadMs,ping].map(x=>x.toFixed(1)),(guest/cached).toFixed(2)+"×");
      }
      for(const value of values)tr.insertCell().textContent=value;
    }
    el("section").hidden=false;
    el("#status").textContent=adaptive
      ?"All 27 queries matched. Disconnect fallback passed. Included connection probe cost was "+Math.round(result.setupMs)+" ms."
      :"All 18 timed queries returned identical results across all three paths.";
  }catch(e){el("#status").textContent="Test stopped. "+e.message.slice(0,320)}
  finally{controls.forEach(c=>c.disabled=false)}
}
