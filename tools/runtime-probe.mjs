// One outstanding byte per request. A raw PTY suppresses the built-in echo.
// The guest must read the byte and send a different, checked reply.
export function terminalProbe(pty) {
  let waiter, ended=false;
  const finish=()=>{ended=true;waiter?.reject(Error("Guest terminal ended"));};
  pty.ended.catch(finish);
  pty.output.pipeTo(new WritableStream({write(chunk){
    for (const byte of chunk) {
      if (!waiter || waiter.expected!==byte) {
        ended=true;
        waiter?.reject(Error("Unexpected terminal output"));
        return;
      }
      waiter.resolve(performance.now()-waiter.start);
      waiter=undefined;
    }
  }})).then(finish,finish);
  function wait(expected,key) {
    if (ended || waiter) throw Error("Terminal unavailable");
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>waiter.reject(Error("Terminal timeout")),30000);
      waiter={expected,start:performance.now(),
        resolve:ms=>{clearTimeout(timer);resolve(ms);},
        reject:e=>{clearTimeout(timer);ended=true;waiter=undefined;reject(e);}};
      if (key) {
        const request=waiter;
        const fail=e=>{if(waiter===request) request.reject(e);};
        try { pty.write(key).catch(fail); } catch(e) { fail(e); }
      }
    });
  }
  let index=0;
  return {ready:wait(33),key:()=>{const code=97+(index%26);const pending=wait(code-32,String.fromCharCode(code));index++;return pending;}};
}
export const terminalCommand="stty raw -echo; exec python3 -u -c 'import os\nos.write(1,b\"!\")\nwhile True: os.write(1,os.read(0,1).upper())'";
export function quantile(samples,p){
  if (!samples.length || !samples.every(n=>Number.isFinite(n)&&n>=0) || !(p>0 && p<=1))
    throw Error("Invalid latency samples");
  return samples.toSorted((a,b)=>a-b)[Math.ceil(samples.length*p)-1];
}
