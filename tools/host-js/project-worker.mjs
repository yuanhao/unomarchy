import {parentPort} from "node:worker_threads";
import {createProject} from "./project-task.mjs";
const dispatch=createProject();
parentPort.on("message",raw=>parentPort.postMessage(JSON.stringify(dispatch(JSON.parse(raw)))));
