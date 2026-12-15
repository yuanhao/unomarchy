// Research only. Restrict a process tree, never the VM, session or kernel.
export function launchPrefix(mask){
  if(mask===undefined||mask==="all")return "";
  if(mask!=="0-1"&&mask!=="0-2")throw Error("Unsupported lab affinity");
  return "taskset -c "+mask+" ";
}
export function runtimeDelta(vm,before){
  const jit=vm.stats().jit;
  if(jit.failed!==before.failed||jit.refused!==before.refused)throw Error("JIT failure");
  return {compiled:jit.compiled-before.compiled,compileMs:Math.round(jit.compileMs-before.compileMs)};
}
