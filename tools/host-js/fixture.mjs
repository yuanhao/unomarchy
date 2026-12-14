import {execFileSync} from "node:child_process";
// Only committed source from the fixed research revision. No mounted directories.
export const ref="b2d432ff3626be9f41e5457f31a4ceaff260058d";
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"});
const names=git("ls-tree","-r","--name-only",ref,"site","tools").trim().split("\n")
  .filter(name=>name.endsWith(".mjs"));
export const files=names.map(name=>[name,git("show",ref+":"+name)]);
