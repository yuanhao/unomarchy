import {createKernel} from "unkernel/node";
import {resolve} from "node:path";
import {readFileSync} from "node:fs";
const jit=!process.argv.includes("--interpreter");
const vm=await createKernel({distro:resolve("arch-next.erofs"),worker:true,shm:true,cpus:4,memoryMiB:2048,jit});
try {
  const r=await vm.exec("python3",["-"],{input:readFileSync(new URL("./arm-family.py",import.meta.url),"utf8"),signal:AbortSignal.timeout(150000)});
  if(r.exitCode) throw Error(String(r.stderr).slice(-600));
  const rows=String(r.stdout).trim().split("\n").map(line=>JSON.parse(line));
  if(rows.length!==48) throw Error("Incomplete family run");
  for(const row of rows) console.log(JSON.stringify({jit,...row}));
} finally {vm.stop();}
