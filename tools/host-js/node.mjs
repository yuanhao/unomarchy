import {createKernel,nodeFs} from "unkernel/node";
import {createHeadless} from "wland/headless";
import {resolve} from "node:path";
import {Worker} from "node:worker_threads";
import {trial} from "./trial.mjs";
const app=process.argv[2]||"chromium";
if(!["chromium","ladybird"].includes(app))throw Error("Unknown browser");
const mounts=app==="ladybird"?{"/mnt/lab":{fs:nodeFs(resolve(process.argv[3])),readOnly:true}}:undefined;
console.log(JSON.stringify(await trial({createKernel,distro:resolve("arch-next.erofs"),Worker,app,mounts,createHeadless,adaptive:process.argv.includes("--adaptive"),heavy:process.argv.includes("--fuzzy"),persistent:!process.argv.includes("--http")})));
