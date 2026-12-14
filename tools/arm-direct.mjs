// Dev-only, fixed length variant of the pinned SMP user_mode_loop.
// Insert the existing default target at index 0 to dispatch on the byte
// directly. Keep section lengths and all subsequent code offsets intact.
import { createHash } from "node:crypto";

export function directDispatch(smp) {
  if(createHash("sha256").update(smp).digest("hex")!==
     "eb96c54d2a0bc77cf40681dd35ba35fab7f95b76a37b3678c8702f0ef27b05ea")
    throw Error("Unexpected SMP kernel");
  const prefix=Buffer.from("220242ff0183a741016b0e59","hex");
  const offset=smp.indexOf(prefix);
  if(offset<0 || offset!==smp.lastIndexOf(prefix)) throw Error("Ambiguous dispatch");
  let p=offset+prefix.length;
  for(let i=0;i<89;i++) while(smp[p++]&128) {}
  if(smp[p]!==0xa1 || smp[p+1]!==1) throw Error("Unexpected default target");
  const result=Buffer.from(smp);
  // local.tee 2, i32.wrap_i64, i32.const 255, i32.and, nop,
  // br_table 90, depth 161, followed by all original entries and default.
  Buffer.from("2202a741ff0171010e5aa101","hex").copy(result,offset);
  if(!WebAssembly.validate(result)) throw Error("Invalid kernel");
  return result;
}
