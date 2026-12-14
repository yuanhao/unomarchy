// Enabled only by the local offline lab. Install a new filter, never replace gzip.
export async function installWasiGzip(vm,serveWasiPrograms,bytes){
  if(!(bytes instanceof Uint8Array)||!WebAssembly.validate(bytes)) throw Error("Invalid WASI build");
  const server=serveWasiPrograms(vm.vsock,{sharedMemory:true});
  try{
    const r=await vm.exec("bash",["-ec",`set -o pipefail
umask 077
test -x /usr/lib/kw/kwwasi
dir=$(mktemp -d /tmp/uno-wasi.XXXXXXXX)
trap 'rm -rf -- "$dir"' EXIT
cat > "$dir/gzip"
chmod 700 "$dir/gzip"
printf "round trip" | "$dir/gzip" | gzip -dc | grep -qx "round trip"
ln -T "$dir/gzip" /tmp/uno-gzip`],{input:bytes,signal:AbortSignal.timeout(30000)});
    if(r.exitCode!==0) throw Error("WASI gzip self-test failed");
    vm.exited?.then(()=>server.close(),()=>server.close());
    return server;
  }catch(e){server.close();throw e;}
}
