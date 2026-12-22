// Diagnostic only: log wall time of every synchronous child process started by this Node process.
// Usage: NODE_OPTIONS=--import=file:///.../spawn-timer.mjs  S07_SPAWN_LOG=<file>
import fs from 'node:fs';import cp from 'node:child_process';import {syncBuiltinESMExports} from 'node:module';
const log=process.env.S07_SPAWN_LOG;
if(log){
 const t0=Date.now();
 for(const name of ['execFileSync','spawnSync','execSync']){
  const original=cp[name];
  const wrapped=function(...args){
   const start=Date.now();
   try{return original.apply(this,args);}
   finally{fs.appendFileSync(log,JSON.stringify({pid:process.pid,fn:name,cmd:String(args[0]).split(/[\\/]/).pop(),mode:args[2]?.env?.LW_ACL_MODE??null,target:args[2]?.env?.LW_ACL_TARGET?.split(/[\\/]/).slice(-2).join('/')??null,atMs:start-t0,ms:Date.now()-start})+'\n');}
  };
  Object.defineProperties(wrapped,Object.getOwnPropertyDescriptors(original));
  cp[name]=wrapped;
 }
 syncBuiltinESMExports();
}
