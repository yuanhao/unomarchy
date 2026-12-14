export function summarize(values) {
  const sorted = [...values].sort((a,b)=>a-b);
  const pct = p => sorted[Math.ceil(sorted.length*p)-1] ?? null;
  return {count: sorted.length, median:pct(.5), p95:pct(.95)};
}
// Title changes travel through the real guest window manager. No debugging port needed.
const layout = `<!doctype html><title>UNO_START</title><body><script>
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
`;
export const fixture = layout + `const gaps=[];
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

// Gate scrolling on a key so startup and each pass have separate samples.
export const scrollFixture = layout + `
let phase=0;
function arm() {
  addEventListener("keydown",()=>{
    ++phase;
    const gaps=[];
    let prev=0;
    requestAnimationFrame(function tick(t){
      if(prev) gaps.push(t-prev);
      prev=t;
      // Absolute targets avoid accumulating rounding at fractional DPR.
      scrollTo(0,24*(phase%2 ? gaps.length+1 : 120-gaps.length));
      if(gaps.length<120) return requestAnimationFrame(tick);
      result.frame=summary(gaps);
      result.y=scrollY;
      result.dpr=devicePixelRatio;
      document.title="END"+phase+" "+JSON.stringify(result);
      arm();
    });
  },{once:true});
}
arm();
document.title="LOADED";
</script>`;

// Observe live output changes at a fixed reading position. The title
// reports the guest's own layout after two animation callbacks.
export const transitionFixture = layout + `
let sequence=0;
function observe(){
  const ratio=devicePixelRatio;
  const query=matchMedia("(resolution: "+ratio+"dppx)");
  query.addEventListener("change",observe,{once:true});
  const id=sequence++;
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    const row=document.elementFromPoint(32,32);
    document.title="SCALE"+id+" "+JSON.stringify({
      dpr:devicePixelRatio,y:scrollY,height:document.body.offsetHeight,
      row:row?.textContent.slice(0,40),sum:result.sum
    });
  }));
}
scrollTo(0,2904);
observe();
</script>`;
