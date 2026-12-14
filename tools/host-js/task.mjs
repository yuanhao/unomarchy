// Fixed functions shared verbatim by the guest page and the host worker.
export function makeRows(size){
  return Array.from({length:size},(_,id)=>({id,title:"Notebook entry "+id,rank:id*173%4093}));
}
export function search(rows,seed){
  return rows.filter(r=>(r.rank+seed)%3!==0)
    .sort((a,b)=>((a.rank+seed*79)%4093)-((b.rank+seed*79)%4093)||a.id-b.id)
    .slice(0,40).map(r=>r.title.toLowerCase()+" · "+r.rank);
}

// Rank typo-tolerant search results by Levenshtein distance, then row ID.
export function fuzzy(rows,seed){
  const q="Notebok entry "+(seed*757+13);
  const d=new Uint16Array(q.length+1);
  function distance(text){
    for(let i=0;i<d.length;i++)d[i]=i;
    for(let j=0;j<text.length;j++){
      let diagonal=d[0];
      d[0]=j+1;
      for(let i=1;i<d.length;i++){
        const above=d[i];
        d[i]=Math.min(above+1,d[i-1]+1,diagonal+(q.charCodeAt(i-1)===text.charCodeAt(j)?0:1));
        diagonal=above;
      }
    }
    return d[q.length];
  }
  return rows.map(row=>({row,score:distance(row.title)}))
    .sort((a,b)=>a.score-b.score||a.row.id-b.row.id)
    .slice(0,40).map(({row,score})=>row.title+" · "+score);
}
