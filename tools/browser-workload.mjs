export function summarize(values) {
  const sorted = [...values].sort((a,b)=>a-b);
  const pct = p => sorted[Math.ceil(sorted.length*p)-1] ?? null;
  return {count: sorted.length, median:pct(.5), p95:pct(.95)};
}
// Title changes travel through the real guest window manager. No debugging port needed.
export const fixture = `<!doctype html><title>UNO_START</title><body><script>
const summary = ${summarize};
const result = {}, start = performance.now();
let sum=0;
for(let i=0;i<200000;i++) sum += Math.sqrt(i);
result.sum=Math.floor(sum);
result.js=Math.round(performance.now()-start);
const dom=performance.now();
for(let i=0;i<2000;i++){
  const row=document.createElement("div");
  row.textContent="Frame benchmark "+i;
  document.body.append(row);
}
result.height=document.body.offsetHeight;
result.dom=Math.round(performance.now()-dom);
const gaps=[];
let prev=0;
requestAnimationFrame(function tick(t){
  if(prev) gaps.push(t-prev);
  prev=t;
  scrollBy(0,24);
  if(gaps.length<90) return requestAnimationFrame(tick);
  result.frame=summary(gaps);
  addEventListener("keydown",()=>{
    const k=performance.now();
    document.body.style.background="orange";
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      document.title="UNO_KEY_"+Math.round(performance.now()-k)+" "+JSON.stringify(result);
    }));
  },{once:true});
  document.title="UNO_READY";
});
</script>`;
