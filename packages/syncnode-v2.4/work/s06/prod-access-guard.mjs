// S06-05 audit preload: records (does not block) any filesystem access under the production SyncNode data
// homes or any local connection to the running relay/workflow ports. Loaded via NODE_OPTIONS=--import=<file URL>.
// Real locations come from S06_REAL_* so tests that override LOCALAPPDATA/USERPROFILE cannot hide from it.
import fs from 'node:fs';import fsp from 'node:fs/promises';import net from 'node:net';import path from 'node:path';
import {syncBuiltinESMExports} from 'node:module';
const log=process.env.S06_GUARD_LOG;
const local=process.env.S06_REAL_LOCALAPPDATA,profile=process.env.S06_REAL_USERPROFILE,repo=process.env.S06_REPO_PACKAGES;
if(log&&local&&profile&&repo){
 const prefixes=[path.join(local,'SyncNode'),path.join(profile,'SyncNodeEvidence'),path.join(repo,'tron-policy')+path.sep].map(p=>p.toLowerCase());
 const append=fs.appendFileSync.bind(fs);
 const where=()=>(new Error().stack??'').split('\n').slice(3).map(l=>l.trim()).filter(l=>!l.includes('prod-access-guard')&&!l.startsWith('at node:')).slice(0,3);
 const record=entry=>{try{append(log,JSON.stringify({pid:process.pid,main:process.argv[1],...entry,at:where()})+'\n');}catch{}};
 const watched=p=>{
  if(typeof p!=='string'&&!(p instanceof URL)&&!Buffer.isBuffer(p))return null;
  let s;try{s=path.resolve(p instanceof URL?new URL(p).pathname.replace(/^\/([A-Za-z]:)/,'$1'):String(p)).toLowerCase();}catch{return null;}
  return prefixes.some(prefix=>s.startsWith(prefix))?s:null;
 };
 const wrap=(obj,names,kind)=>{for(const name of names){const original=obj[name];if(typeof original!=='function')continue;
  obj[name]=function(first,...rest){const hit=watched(first);if(hit)record({kind,op:name,path:hit});
   if((name==='renameSync'||name==='copyFileSync'||name==='rename'||name==='copyFile')){const second=watched(rest[0]);if(second)record({kind,op:name,path:second});}
   return original.call(this,first,...rest);};
  // Keep attached helpers such as realpathSync.native and fs.promises' own properties.
  for(const key of Reflect.ownKeys(original))if(!(key in obj[name]))Object.defineProperty(obj[name],key,Object.getOwnPropertyDescriptor(original,key));}};
 wrap(fs,['readFileSync','writeFileSync','appendFileSync','openSync','existsSync','statSync','lstatSync','readdirSync','mkdirSync','renameSync','rmSync','unlinkSync','copyFileSync','createReadStream','createWriteStream','accessSync','realpathSync','readFile','writeFile','open','stat','readdir','mkdir','rm','unlink','rename','copyFile','access'],'fs');
 wrap(fsp,['readFile','writeFile','appendFile','open','stat','lstat','readdir','mkdir','rm','unlink','rename','copyFile','access'],'fs/promises');
 syncBuiltinESMExports();
 const connect=net.Socket.prototype.connect;
 net.Socket.prototype.connect=function(...args){
  const o=Array.isArray(args[0])?args[0][0]:args[0];const port=Number(typeof o==='object'&&o?o.port:o),host=typeof o==='object'&&o?o.host:(typeof args[1]==='string'?args[1]:undefined);
  if((port===8443||port===8785)&&(!host||/^(localhost|127\.\d+\.\d+\.\d+|::1)$/i.test(host)))record({kind:'net',op:'connect',port,host:host??null});
  return connect.apply(this,args);
 };
}
