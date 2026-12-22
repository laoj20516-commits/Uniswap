/**
 * R5.37 Appium navigation line (NOT PWA DeepLink).
 *
 *   # On Mac Appium host (same process as WebDriver):
 *   $env:R537_APPIUM_SELECTORS = "$env:USERPROFILE\SyncNodeEvidence\R537\tronlink-export-selectors.json"
 *   $env:R537_TASK_ID = "<task from PWA /api/r537/migration>"
 *   $env:R537_ORIGIN = "https://your-v25-origin"
 *   # inject: globalThis.__R537_APPIUM_DRIVER__ = driver
 *   node scripts/r537-appium-export-nav.mjs
 *
 * Uses activateApp(bundleId) + selector clicks only.
 * Never opens tronlinkoutside://.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHandoffTask,applyEvent} from '../automation/r537/handoff-state.mjs';
import {runAppiumNavLine,APPIUM_NAV_LINE} from '../automation/r537/appium-nav-line.mjs';
import {buildNavOnlyEvidence,buildChannelSnapshot} from '../automation/r537/navigation-evidence.mjs';
import {defaultAcl,ensurePrivateDir,pathSafetyProblems} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {writePrivateFileExclusive} from '../../sync-node-tron/scripts/local-wallet-setup-vault.mjs';

const pkg=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const repoRoot=path.resolve(pkg,'../..');
const evidenceDir=path.resolve(process.env.R537_EVIDENCE||path.join(process.env.USERPROFILE,'SyncNodeEvidence','R537'));
if(pathSafetyProblems(evidenceDir,{repoRoot}).length)throw Error('evidence-dir unsafe');
ensurePrivateDir(evidenceDir,{acl:defaultAcl(),repoRoot});

const selectorsPath=process.env.R537_APPIUM_SELECTORS||path.join(evidenceDir,'tronlink-export-selectors.json');
const driver=globalThis.__R537_APPIUM_DRIVER__||null;
const taskId=process.env.R537_TASK_ID||null;
const origin=(process.env.R537_ORIGIN||'').replace(/\/$/,'');
const ownerBase58=process.env.R537_OWNER_BASE58||null;
const deviceId=process.env.R537_DEVICE_ID||null;

function primeLocalTask(){
 const task=createHandoffTask({
  taskId:taskId||undefined,
  ownerBase58,
  deviceId,
  wdaBundleId:process.env.R537_WDA_BUNDLE_ID||null,
 });
 // Local dry-run without V2.5: advance to OWNER_VERIFIED so nav can run.
 if(deviceId&&/^[0-9a-f]{64}$/.test(deviceId))applyEvent(task,'DEVICE_AUTHORIZED',{deviceId});
 else applyEvent(task,'DEVICE_AUTHORIZED',{deviceId:'ab'.repeat(32)});
 if(ownerBase58)applyEvent(task,'OWNER_VERIFIED',{ownerBase58});
 else applyEvent(task,'OWNER_VERIFIED',{ownerBase58:'TLocalNavOnly'});
 return task;
}

async function syncRemoteExportPageReady(view){
 if(!origin||!taskId)return {synced:false,reason:'NO_REMOTE'};
 const res=await fetch(`${origin}/api/r537/migration/${encodeURIComponent(taskId)}/export-page-ready`,{
  method:'POST',
  headers:{
   'content-type':'application/json',
   accept:'application/json',
   'x-r537-automation':'1',
  },
  body:JSON.stringify({source:APPIUM_NAV_LINE,taskStatus:view?.status||null}),
 });
 const json=await res.json().catch(()=>({}));
 return {synced:res.ok,status:res.status,json};
}

let selectorsStatus='MISSING';
let navPack={
 line:APPIUM_NAV_LINE,
 deeplinkUsed:false,
 NAV_ONLY_COMPLETE:false,
 NAV_REACHED_EXPORT_SCREEN:false,
 reason:'NO_SESSION',
};
let task=primeLocalTask();

if(!fs.existsSync(selectorsPath)){
 selectorsStatus='MISSING';
 navPack.reason='SELECTORS_MISSING';
}else if(!driver){
 selectorsStatus='NO_DRIVER';
 navPack.reason='APPIUM_UNCONFIGURED';
 navPack.hint='Set globalThis.__R537_APPIUM_DRIVER__ in the Appium host process';
}else{
 try{
  const out=await runAppiumNavLine({task,driver,selectorsPath});
  selectorsStatus='OK';
  navPack={
   line:out.line,
   deeplinkUsed:false,
   ...out.nav,
   task:out.task,
   evidence:out.evidence,
   channel:out.channel,
  };
  task=out.task?{...task,status:out.task.status,taskId:out.task.taskId}:task;
  const remote=await syncRemoteExportPageReady(out.task);
  navPack.remoteSync=remote;
 }catch(e){
  selectorsStatus=e.code||String(e.message||e).slice(0,120);
  navPack={line:APPIUM_NAV_LINE,deeplinkUsed:false,NAV_ONLY_COMPLETE:false,NAV_REACHED_EXPORT_SCREEN:false,reason:selectorsStatus};
 }
}

let windowsReusable=false;
const winMarker=path.join(evidenceDir,'WINDOWS_PATH_REUSABLE.json');
if(fs.existsSync(winMarker)){
 try{windowsReusable=JSON.parse(fs.readFileSync(winMarker,'utf8')).WINDOWS_PATH_REUSABLE===true;}catch{/* ignore */}
}

const evidence=buildNavOnlyEvidence(navPack,typeof task.status==='string'?task:null);
const channel=buildChannelSnapshot({...evidence,WINDOWS_PATH_REUSABLE:windowsReusable});
const pack={
 ...evidence,
 ...channel,
 line:APPIUM_NAV_LINE,
 deeplinkUsed:false,
 deeplinkNote:'PWA tronlinkoutside DeepLink is a separate optional path; this script never uses it',
 selectorsPath:fs.existsSync(selectorsPath)?selectorsPath:null,
 selectorsStatus,
 taskId:taskId||task.taskId||null,
 taskStatus:task.status||evidence.status,
 remoteOrigin:origin||null,
 humanRelease:'R5.37 APPIUM_NAV_LINE — holder auth/copy and clipboard bridge are separate stages',
 navPack,
};

const stamped=writePrivateFileExclusive({
 dir:evidenceDir,
 fileName:`r537-appium-nav-${Date.now()}.json`,
 text:JSON.stringify(pack,null,2)+'\n',
 acl:defaultAcl(),
 repoRoot,
}).file;

const markerName=evidence.NAV_ONLY_COMPLETE?'NAV_ONLY_COMPLETE.json':'NAV_EXPORT_PENDING.json';
const markerPath=path.join(evidenceDir,markerName);
if(fs.existsSync(markerPath))fs.unlinkSync(markerPath);
writePrivateFileExclusive({
 dir:evidenceDir,
 fileName:markerName,
 text:JSON.stringify({...pack,evidence:path.basename(stamped)},null,2)+'\n',
 acl:defaultAcl(),
 repoRoot,
});

console.log(JSON.stringify({
 written:stamped,
 marker:markerName,
 line:APPIUM_NAV_LINE,
 deeplinkUsed:false,
 NAV_ONLY_COMPLETE:evidence.NAV_ONLY_COMPLETE,
 V3_ACQUISITION_CHANNEL_READY:channel.V3_ACQUISITION_CHANNEL_READY,
 selectorsStatus,
 taskId:pack.taskId,
 taskStatus:pack.taskStatus,
},null,2));
