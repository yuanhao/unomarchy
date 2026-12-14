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

// Requires a running WASI service. Publish only after comparing real output.
export async function installWasiSearch(vm,bytes){
  if(!(bytes instanceof Uint8Array)||!WebAssembly.validate(bytes)) throw Error("Invalid search build");
  const r=await vm.exec("bash",["-ec",`set -o pipefail
umask 077
dir=$(mktemp -d /tmp/uno-search.XXXXXXXX)
trap 'rm -rf -- "$dir"' EXIT
cat > "$dir/search"
chmod 700 "$dir/search"
printf 'one\\ntwo two\\nthree' > "$dir/text"
"$dir/search" two < "$dir/text" | grep -Fxq '2:two two'
"$dir/search" -c three < "$dir/text" | grep -Fxq 1
ln -T "$dir/search" /tmp/uno-search`],{input:bytes,signal:AbortSignal.timeout(30000)});
  if(r.exitCode!==0) throw Error("WASI search self-test failed: "+String(r.stderr).slice(-180));
}
