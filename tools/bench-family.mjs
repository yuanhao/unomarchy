import {registerKernel} from "./arm-registers.mjs";
import {vectorKernel} from "./arm-vector.mjs";
import {createKernel} from "unkernel/node";
import {resolve} from "node:path";
import {readFileSync} from "node:fs";
const jit=!process.argv.includes("--interpreter");
const vector=process.argv.includes("--vector");
const registers=process.argv.includes("--registers");
if(registers && vector) throw Error("Run register narrowing separately");
const kernel=registers?await registerKernel():vector?await vectorKernel():undefined;
const vm=await createKernel({kernel,distro:resolve("arch-next.erofs"),worker:true,shm:true,cpus:4,memoryMiB:2048,jit});
try {
  const r=await vm.exec("python3",["-"],{input:readFileSync(new URL("./arm-family.py",import.meta.url),"utf8"),signal:AbortSignal.timeout(150000)});
  if(r.exitCode) throw Error(String(r.stderr).slice(-600));
  const rows=String(r.stdout).trim().split("\n").map(line=>JSON.parse(line));
  if(rows.length!==48) throw Error("Incomplete family run");
  const jitStats=vm.stats().jit;
  if(jitStats.failed || jitStats.refused) throw Error("Guest translation failed or refused");
  for(const row of rows) console.log(JSON.stringify({jit,vector,registers,...row}));
} finally {vm.stop();}
