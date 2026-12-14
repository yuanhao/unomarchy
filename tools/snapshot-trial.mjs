import { rpcSession } from "./snapshot-session.mjs";
import { agentFiles } from "./agent-files.mjs";

function assert(ok, message = "Snapshot trial invariant failed") {
  if (!ok) throw Error(message);
}

// A fresh VM per trial. Never accept a running desktop or a snapshot from disk.
// Caller checks the pinned Pi artifact before entering the timed region.
export async function runSnapshot({createKernel,encodeSnapshot,decodeSnapshot}, distro, file, report) {
  const app = file ? "pi" : "python";
  const cfg = {distro,worker:true,shm:true,cpus:4,memoryMiB:1024};
  if (file) cfg.mounts = {"/mnt/agents":{fs:agentFiles([["pi",file]]).fs,readOnly:true}};
  const python = `import json,sys,sqlite3,uuid
db=sqlite3.connect(":memory:")
db.execute("create table valueset(n integer)")
db.executemany("insert into valueset values(?)",((i,) for i in range(10000)))
session=str(uuid.uuid4())
name=None
for line in sys.stdin:
    msg=json.loads(line)
    if msg["type"]=="set_session_name": name=msg["name"]
    print(json.dumps(dict(type="response",command=msg["type"],id=msg["id"],success=True,
        data=dict(sessionId=session,sessionName=name,total=db.execute("select sum(n) from valueset").fetchone()[0]))))
`;
  const command = "stty -echo; mkdir -p /home/user/snap/empty; cd /home/user/snap/empty; "+
    "exec env -i HOME=/home/user/snap TERM=xterm PATH=/usr/local/bin:/usr/bin:/bin LANG=C.UTF-8 "+
    "SHELL=/bin/bash USER=user PI_SKIP_VERSION_CHECK=1 "+
    (app==="pi" ? "/mnt/agents/pi --mode rpc --no-session" : "python3 -u -c '"+python+"'");
  const now = () => performance.now();
  const ms = start => Math.round(now()-start);
  const log = fields => report({app,...fields});
  async function state(rpc) {
    const data = await rpc("get_state");
    assert(data?.sessionId);
    if (app==="pi") assert(data.isStreaming===false && data.messageCount===0);
    else assert(data.total===49995000);
    return data;
  }

  let vm;
  try {
    const start = now();
    vm = await createKernel(cfg);
    const bootMs = ms(start);
    const launch = now();
    const pty = await vm.spawn("bash",["-ec",command],{detachable:true,cols:100,rows:30});
    const id = pty.sessionId;
    assert(id);
    const rpc = rpcSession(pty);
    const first = await state(rpc);
    assert(!first.sessionName);
    log({phase:"cold",bootMs,launchMs:ms(launch),totalMs:ms(start)});
    const warm = now();
    assert((await state(rpc)).sessionId===first.sessionId);
    log({phase:"live",totalMs:ms(warm)});
    const save = now();
    let snapshot = await vm.snapshot({stop:true,dropCaches:false});
    vm = undefined;
    assert(snapshot.ttys?.length===1);
    log({phase:"capture",totalMs:ms(save),bytes:snapshot.memory.byteLength,freeBytes:snapshot.freeBytes});
    let encoded;
    for (const mode of ["memory","memory","packed","packed"]) {
      if (mode==="packed" && !encoded) {
        const pack = now();
        encoded = encodeSnapshot(snapshot);
        snapshot = undefined;
        log({phase:"pack",totalMs:ms(pack),bytes:encoded.byteLength});
      }
      const resume = now();
      const restore = snapshot ?? decodeSnapshot(encoded);
      const decodeMs = ms(resume);
      vm = await createKernel({...cfg,restore});
      const bootMs = ms(resume)-decodeMs;
      const client = rpcSession(await vm.attach(id,{replay:false}));
      const data = await state(client);
      const totalMs = ms(resume);
      assert(data.sessionId===first.sessionId && !data.sessionName, "Unexpected restored session");
      const name = "test-"+crypto.randomUUID();
      await client("set_session_name",{name});
      assert((await state(client)).sessionName===name,"Mutation did not stick");
      const check = await vm.exec("bash",["-ec","test ! -e /tmp/snapshot-mutation && echo private > /tmp/snapshot-mutation && test -s /tmp/snapshot-mutation"],{signal:AbortSignal.timeout(30000)});
      assert(check.exitCode===0,"Guest file isolation failed");
      log({phase:mode,totalMs,decodeMs,bootMs,mutationChecked:true,fileChecked:true});
      await vm.stop();
      vm = undefined;
    }
  } finally { await vm?.stop(); }
}
