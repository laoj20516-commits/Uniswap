/**
 * Windows/Mac Appium host watcher for hybrid R5.37:
 * Poll V2.5 for OWNER_VERIFIED / TRONLINK_LAUNCHED tasks and run NAV_ONLY.
 *
 *   set R537_ORIGIN=https://syncnode.tail99c1b6.ts.net:8443
 *   set R537_UDID=...
 *   set R537_APPIUM_SELECTORS=%USERPROFILE%\SyncNodeEvidence\R537\tronlink-export-selectors.json
 *   node scripts/r537-appium-poll-nav.mjs
 *
 * Never DeepLink. Never OCR password. Never tap「复制」.
 */
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';

const origin=(process.env.R537_ORIGIN||'').replace(/\/$/,'');
const intervalMs=Number(process.env.R537_POLL_MS||4000);
const seen=new Set();
const pkg=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const hostRun=path.join(pkg,'scripts','r537-appium-host-run.mjs');

if(!origin.startsWith('https://')){
 console.error(JSON.stringify({ok:false,code:'R537_ORIGIN',hint:'Set R537_ORIGIN to Funnel/V2.5 HTTPS origin'},null,2));
 process.exit(2);
}

async function listTasks(){
 const res=await fetch(`${origin}/api/r537/migrations`,{headers:{accept:'application/json'}});
 const data=await res.json().catch(()=>({}));
 if(!res.ok)throw Object.assign(Error(data.error||'list failed'),{code:data.code||'LIST'});
 return Array.isArray(data.tasks)?data.tasks:[];
}

function runHost(taskId){
 return new Promise((resolve)=>{
  const child=spawn(process.execPath,[hostRun],{
   stdio:'inherit',
   env:{...process.env,R537_TASK_ID:taskId,R537_ORIGIN:origin,R537_KEEP_SESSION:'1'},
  });
  child.on('exit',(code)=>resolve(code||0));
 });
}

console.error(JSON.stringify({phase:'watching',origin,intervalMs,hostRun},null,2));

setInterval(async()=>{
 try{
  const tasks=await listTasks();
  for(const t of tasks){
   if(!t?.taskId)continue;
   if(t.status!=='OWNER_VERIFIED'&&t.status!=='TRONLINK_LAUNCHED')continue;
   if(seen.has(t.taskId))continue;
   seen.add(t.taskId);
   console.error(JSON.stringify({phase:'nav',taskId:t.taskId,status:t.status},null,2));
   const code=await runHost(t.taskId);
   console.error(JSON.stringify({phase:'nav_done',taskId:t.taskId,exit:code},null,2));
  }
 }catch(e){
  console.error(JSON.stringify({phase:'poll_err',message:String(e.message||e).slice(0,240)},null,2));
 }
},intervalMs);
