import {createKernel,serveWasiPrograms} from "unkernel/node";
import {resolve} from "node:path";
import {readFileSync} from "node:fs";
import {installWasiGzip} from "./wasi-lab.mjs";
const vm=await createKernel({worker:true,shm:true,cpus:4,memoryMiB:1024,distro:resolve("arch-next.erofs")});
let server;
try{
  server=await installWasiGzip(vm,serveWasiPrograms,readFileSync(process.argv[2]));
  const r=await vm.exec("bash",["-ec",`cd /tmp
set -o pipefail
echo hello | ./uno-gzip | ./uno-gzip -d | grep -qx hello
for size in 0 1 131071 131072 131073 4194304; do
  head -c "$size" /dev/urandom > plain
  gzip -nc < plain > gnu
  ./uno-gzip -d < gnu | cmp - plain
  ./uno-gzip < plain > wasi
  gzip -dc < wasi | cmp - plain
  cat plain plain > twice
  cat gnu wasi | ./uno-gzip -d | cmp - twice
done
reject(){
  code=0
  ./uno-gzip -d < "$1" > /dev/null || code=$?
  test "$code" = 1
}
reject /dev/null
echo bad > invalid
reject invalid
head -c -1 gnu > short
reject short
cat wasi short > partial
reject partial
python3 -c 'b=bytearray(open("gnu","rb").read()); b[-8]^=1; open("crc","wb").write(b)'
reject crc
code=0
./uno-gzip -x </dev/null >/dev/null || code=$?
test "$code" = 2
echo OK`],{signal:AbortSignal.timeout(90000)});
  if(r.exitCode!==0 || String(r.stdout).trim()!=="OK")throw Error("gzip check failed "+String(r.stderr).slice(-200));
  console.log("18 differential checks, 5 malformed streams and invalid argument passed");
}finally{server?.close();await vm.stop()}
