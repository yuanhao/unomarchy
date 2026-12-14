// Experimental, caller-initiated export from a trusted disposable guest.
// The caller supplies absolute guest paths. No override of the Linux gzip command.
const limit=4*1024*1024;
async function shell(vm,script,args,input){
  const r=await vm.exec("bash",["-ec","set -o pipefail; umask 077; "+script,"bulk",...args],
    {input,signal:AbortSignal.timeout(60000)});
  if(r.exitCode!==0) throw Error("Guest file operation failed: "+String(r.stderr).slice(-180));
  return String(r.stdout).trim();
}
export async function gzipGuestFile(vm,source,destination,{accelerate=true}={}){
  for(const path of [source,destination])
    if(typeof path!=="string"||!path.startsWith("/")||path.includes("\0")) throw Error("Expected absolute guest path");
  const nonce=crypto.randomUUID();
  const name="bulk-"+nonce,staged="/dev/shm/"+name;
  const temp=destination+".part-"+nonce;
  const args=[source,destination,temp,staged];
  // Publish only a complete file. An existing destination makes ln fail.
  const prepare='test -f "$1"; set -C; trap \'rm -f -- "$3" "$4"\' EXIT; ';
  const finish='; ln -T -- "$3" "$2"';
  const fallback=async()=>{
    await shell(vm,prepare+'gzip -n -6 -c -- "$1" > "$3"'+finish,args);
    return "guest";
  };
  if(!accelerate || !vm.shm || typeof CompressionStream!=="function")return fallback();
  let bytes;
  try{
    const state=await shell(vm,`test -f "$1"; set -C
n=$(stat -Lc %s -- "$1")
if (( n < 1048576 || n > ${limit} )); then
  ${prepare}gzip -n -6 -c -- "$1" > "$3"${finish}
  echo guest
else
  head -c ${limit+1} -- "$1" > "$4"
fi`,args);
    if(state==="guest")return "guest";
    const file=await vm.shm.open(name);
    try{
      if(file.size>limit)throw Error("Source grew");
      const data=await file.read();
      const stream=new Blob([data]).stream().pipeThrough(new CompressionStream("gzip"));
      bytes=new Uint8Array(await new Response(stream).arrayBuffer());
    }finally{await file.close();}
  }catch{
    await shell(vm,'rm -f -- "$4"',args);
    return fallback();
  }
  await shell(vm,prepare+'cat > "$3"; test "$(stat -c %s -- "$3")" = "$5"'+finish,[...args,String(bytes.length)],bytes);
  return "host";
}
