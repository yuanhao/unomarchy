export function workload() {
  const rows=Array.from({length:4000},(_,i)=>({id:i,title:"Item "+i,rank:(i*173)%4093}));
  const payload=JSON.stringify(rows);
  const rounds=[];
  let check=0;
  for(let n=0;n<4;n++){
    const t=performance.now();
    for(let i=0;i<10;i++){
      const items=JSON.parse(payload).filter(row=>row.rank%3!==0).sort((a,b)=>a.rank-b.rank);
      for(const row of items) check=(check+row.title.toLowerCase().length+row.id)|0;
    }
    const mid=performance.now();
    let x=n;
    for(let i=0;i<1000000;i++) x=(Math.imul(x^i,16777619)+1)|0;
    check^=x;
    rounds.push([Math.round(mid-t),Math.round(performance.now()-mid)]);
  }
  return {rounds,check};
}
export const html='<title>start</title><script>document.title="DONE"+JSON.stringify(('+workload.toString()+')())</script>';
export const reference=workload().check;
