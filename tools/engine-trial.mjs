// Dev-only. A comparison must run both SDKs on the same supported Node.
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {createHash} from "node:crypto";
import {yieldKernel} from "./arm-yield.mjs";

export async function trialEngine(mode,dir,interval=20){
  if(mode==="pinned" || mode==="binaryen"){
    const {createKernel}=await import("unkernel/node");
    const original=await yieldKernel(interval);
    if(mode==="pinned")return {createKernel,kernel:original};
    if(interval!==20)throw Error("Cannot combine trials");
    const kernel=readFileSync(resolve(dir,"portable.wasm"));
    const hash=createHash("sha256").update(kernel).digest("hex");
    if(hash!=="ff6baf3e03fb5c279353b7500878a9f13ee7e57e05e0389f034c131edf1b35fd")throw Error("Unexpected optimized kernel");
    return {createKernel,kernel:Uint8Array.from(kernel)};
  }
  if(mode!=="released" || interval!==20)throw Error("Invalid SDK trial");
  const pkg=resolve(dir,"node_modules/unkernel");
  const {name,version}=JSON.parse(readFileSync(resolve(pkg,"package.json")));
  if(name!=="unkernel"||version!=="0.3.0-261211-8c60aa6")throw Error("Unexpected SDK");
  const {createKernel}=await import(pathToFileURL(resolve(pkg,"dist/node.mjs")));
  return {createKernel};
}
