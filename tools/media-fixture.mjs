import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

export function mediaFixture(dir) {
  const file=dir+"/clip.webm";
  execFileSync("ffmpeg",["-v","error","-f","lavfi","-i","testsrc2=size=640x360:rate=30",
    "-t","4","-an","-c:v","libsvtav1","-preset","11","-crf","38","-g","120",file],{stdio:"pipe"});
  const data=readFileSync(file);
  let requests=0, done;
  const result=new Promise(resolve=>{done=resolve});
  function serve(req,res) {
    res.setHeader("Cache-Control","no-store");
    if(req.url==="/") {
      res.setHeader("Content-Type","text/html");
      return res.end('<video muted playsinline></video><pre></pre><script>('+play.toString()+')()</script>');
    }
    if(/^\/clip\?\d+$/.test(req.url)) {
      requests++;
      res.setHeader("Content-Type","video/webm");
      return res.end(data);
    }
    const match=/^\/report\/(tick|ended|failed)\/(\d+)\/(\d+)\/(\d+)\/(\d+)\/(\d+)\/(\w+)$/.exec(req.url);
    if(match) {
      const [,state,ms,played,frames,drops,waits,detail]=match;
      const row={state,ms:+ms,played:+played,frames:+frames,drops:+drops,waits:+waits,detail,requests,clipBytes:data.length};
      console.log(JSON.stringify(row));
      if(state!=="tick") done(row);
    }
    res.writeHead(204).end();
  }
  return {serve,result};
}

// Runs inside the benchmark page. Keep at most three segments ahead.
async function play() {
  const v=document.querySelector("video"), start=performance.now();
  let waits=0;
  v.onwaiting=()=>waits++;
  function report(state,detail="ok") {
    const q=v.getVideoPlaybackQuality();
    const values=[state,Math.round(performance.now()-start),Math.round(v.currentTime*1000),
      q.totalVideoFrames,q.droppedVideoFrames,waits,detail];
    document.querySelector("pre").textContent=values.join(" ");
    return fetch("/report/"+values.join("/"));
  }
  v.onerror=()=>report("failed","video"+v.error.code);
  v.onended=()=>report("ended");
  const once=(obj,event)=>new Promise((resolve,reject)=>{
    const finished=()=>{obj.removeEventListener("error",failed);resolve()};
    const failed=()=>{obj.removeEventListener(event,finished);reject(Error("Media event"))};
    obj.addEventListener(event,finished,{once:true});
    obj.addEventListener("error",failed,{once:true});
  });
  try {
    const source=new MediaSource();
    v.src=URL.createObjectURL(source);
    await once(source,"sourceopen");
    const buffer=source.addSourceBuffer('video/webm; codecs="av01.0.01M.08"');
    for(let i=0;i<30;i++) {
      while(i*4-v.currentTime>8) await once(v,"timeupdate");
      const data=await (await fetch("/clip?"+i)).arrayBuffer();
      buffer.timestampOffset=i*4;
      buffer.appendBuffer(data);
      await once(buffer,"updateend");
      if(!i) await v.play();
      if(i%5===0) await report("tick");
    }
    source.endOfStream();
  } catch(e) { await report("failed",e.name||"event"); }
}
