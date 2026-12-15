// Aggregate counts only. Avoid writing guest names, paths, or addresses.
const hz=Number(process.env.UNO_LAB_TIERS??0);
if(![0,97,500].includes(hz))throw Error("Unsupported sampling frequency");
export const sampleExecution=hz>0;
export const samplingOptions=sampleExecution?{profile:{hz,insns:0}}:{};

export async function tierSnapshot(vm){
  const report=await vm.profile();
  if(!report?.timeSampling)throw Error("Time sampler inactive");
  const tiers={};
  for(const row of report.rows)for(const [tier,count] of Object.entries(row.tiers??{}))
    tiers[tier]=(tiers[tier]??0)+count;
  return {tiers,totals:report.totals};
}
export function tierDelta(a,b){
  const diff=(x,y)=>Object.fromEntries([...new Set([...Object.keys(x),...Object.keys(y)])]
    .map(k=>[k,(y[k]??0)-(x[k]??0)]));
  return {tiers:diff(a.tiers,b.tiers),totals:diff(a.totals,b.totals)};
}
