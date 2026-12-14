import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const median=xs=>{
  const x=xs.toSorted((a,b)=>a-b);
  return (x[(x.length-1)>>1]+x[x.length>>1])/2;
};
for(const file of process.argv.slice(2)){
  const rows=readFileSync(file,"utf8").trim().split("\n").map(JSON.parse);
  assert.equal(rows.length,84);
  const names=["sieve","mem","fib","fp","sha","interp"];
  const sums={stock:Array(6).fill(0),patched:Array(6).fill(0)};
  const compare=(name,a,b)=>{
    const x=median(a),y=median(b);
    console.log(name,x.toFixed(2),y.toFixed(2),((y/x-1)*100).toFixed(2)+"%",b.filter((t,i)=>t<a[i]).length+"/6");
  };
  console.log(file,"stock_ms candidate_ms change faster_pairs");
  for(const name of names){
    const sample=rows.filter(r=>r.name===name);
    assert.equal(new Set(sample.map(r=>r.checksum)).size,1);
    assert.equal(new Set(sample.map(r=>r.instructions)).size,1);
    const times={stock:[],patched:[]};
    for(let i=0;i<7;i++) for(const variant of Object.keys(times)){
      const pair=sample.filter(r=>r.round===i && r.variant===variant);
      assert.equal(pair.length,1);
      const [r]=pair;
      assert.ok(r.compiles>0 && r.ms>0 && r.bytes>0 && r.checksum && r.instructions>0);
      if(i){
        times[variant].push(r.ms);
        sums[variant][i-1]+=r.ms;
      }
    }
    compare(name,times.stock,times.patched);
  }
  compare("suite",sums.stock,sums.patched);
}
