import {readFileSync} from "node:fs";
import {join} from "node:path";
import {strict as assert} from "node:assert";
const [dir,apps=dir]=process.argv.slice(2);
const read=file=>readFileSync(file,"utf8").trim().split("\n");
if(dir==="--trace"){
  const all=new Set(),local=new Set();
  const result={modules:0,bytes:0,duplicates:0,duplicateBytes:0,workerDuplicates:0,workerDuplicateBytes:0};
  for(const line of read(apps)){
    const [worker,size,hash]=line.split(" ");
    assert.match(hash,/^[0-9a-f]{64}$/);
    assert.ok(+size>0);
    result.modules++;result.bytes+=Number(size);
    if(all.has(hash)){result.duplicates++;result.duplicateBytes+=Number(size);}
    if(local.has(worker+hash)){result.workerDuplicates++;result.workerDuplicateBytes+=Number(size);}
    all.add(hash);local.add(worker+hash);
  }
  console.log(JSON.stringify(result));
}else{
  const result=[];
  for(const trial of [1,2,3,4]){
    const get=(k,count)=>{
      const rows=read(join(k==="a"?apps:dir,k+trial)).map(JSON.parse);
      assert.equal(rows.length,count);
      return rows;
    };
    const family=get("f",48),applications=get("a",9),[browser]=get("c",1);
    assert.equal(new Set(family.map(r=>r.trial+":"+r.op)).size,48);
    assert.ok(family.every(r=>r.jit && r.groups===8000096));
    assert.equal(new Set(applications.map(r=>r.name)).size,9);
    assert.ok(applications.every(r=>r.reverse===(trial>2)));
    result.push({trial,stack:trial===2||trial===3,family,applications,browser});
  }
  for(const row of result) console.log(JSON.stringify(row));
}
