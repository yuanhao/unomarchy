import {createKernel,serveWasiPrograms} from "unkernel/node";
import {resolve} from "node:path";
import {readFileSync} from "node:fs";
import {installWasiSearch} from "./wasi-lab.mjs";
const vm=await createKernel({worker:true,shm:true,cpus:4,memoryMiB:1024,distro:resolve("arch-next.erofs")});
const server=serveWasiPrograms(vm.vsock,{sharedMemory:true});
try{
  await installWasiSearch(vm,readFileSync(process.argv[2]));
  const r=await vm.exec("bash",["-ec",`cd /tmp
export LC_ALL=C
printf 'one one\\ntwo\\r\\n\\n-flag\\nthree\\0hit\\n你好\\nfinal' > input
check(){
  for mode in n c;do
    opt=
    if [ "$mode" = c ];then opt=-c;fi
    a=0; b=0
    grep -aF"$mode" -- "$1" <input >reference || a=$?
    /tmp/uno-search $opt "$1" <input >actual || b=$?
    test "$a" = "$b" && test "$a" -lt 2 || exit 3
    cmp reference actual
  done
}
for needle in one two '' '-flag' hit 你好 final absent;do check "$needle";done
: >input; check ''
python3 -c 'print("x"*131071+"needle"+"x"*65536)' >input
check needle
code=0; /tmp/uno-search $'a\\nb' <input || code=$?
test "$code" = 2
echo OK`],{signal:AbortSignal.timeout(60000)});
  if(r.exitCode!==0 || String(r.stdout).trim()!=="OK")throw Error("Search check failed "+String(r.stderr).slice(-200));
  console.log("20 differential checks and invalid-pattern rejection passed");
}finally{server.close();await vm.stop()}
