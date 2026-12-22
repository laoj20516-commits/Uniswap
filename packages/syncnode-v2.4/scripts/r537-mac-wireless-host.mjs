#!/usr/bin/env node
/**
 * R5.37 Mac Wireless Automation Host
 *
 * Prerequisites (once): USB Apple pair + Connect via network + Developer Mode.
 * Daily: same Wi-Fi, Appium 3 + xcuitest 10.x, RemoteXPC tunnel, then this script.
 *
 *   export R537_ORIGIN=https://syncnode.tail99c1b6.ts.net:8443
 *   export R537_UDID=<udid>
 *   export R537_IOS_VERSION=26.2
 *   export R537_TUNNEL_REGISTRY_PORT=43000
 *   export APPIUM_HUB=http://127.0.0.1:4723
 *   export R537_USE_PREINSTALLED_WDA=0   # Mac can xcodebuild; or 1 if preinstalled
 *   node packages/syncnode-v2.4/scripts/r537-mac-wireless-host.mjs
 *
 * Does NOT: OCR password, tap 复制, DeepLink nav, or claim QR replaces Apple pairing.
 */
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {createAppiumW3cDriver,buildXcuiTestCaps} from '../automation/r537/appium-w3c-driver.mjs';
import {loadTronLinkSelectors} from '../automation/r537/appium-session.mjs';
import {runAppiumNavLine,APPIUM_NAV_LINE} from '../automation/r537/appium-nav-line.mjs';
import {createHandoffTask,applyEvent} from '../automation/r537/handoff-state.mjs';

const origin=(process.env.R537_ORIGIN||'').replace(/\/$/,'');
const udid=process.env.R537_UDID||process.env.IOS_UDID||'';
const iosVersion=process.env.R537_IOS_VERSION||process.env.IOS_VERSION||'';
const hub=process.env.APPIUM_HUB||'http://127.0.0.1:4723';
const tunnelPort=Number(process.env.R537_TUNNEL_REGISTRY_PORT||43000);
const intervalMs=Number(process.env.R537_POLL_MS||4000);
const evidenceDir=process.env.R537_EVIDENCE_DIR
 ||path.join(process.env.HOME||'/tmp','SyncNodeEvidence','R537');
const selectorsPath=process.env.R537_APPIUM_SELECTORS
 ||path.join(evidenceDir,'tronlink-export-selectors.json');

if(!origin.startsWith('https://')){
 console.error(JSON.stringify({ok:false,code:'R537_ORIGIN'},null,2));
 process.exit(2);
}
if(!udid){
 console.error(JSON.stringify({ok:false,code:'R537_UDID',hint:'xcrun devicectl list devices'},null,2));
 process.exit(2);
}

const seen=new Set();
let hostToken=null;

async function httpJson(method,url,body,headers={}){
 const res=await fetch(url,{
  method,
  headers:{'content-type':'application/json',accept:'application/json',...headers},
  body:body===undefined?undefined:JSON.stringify(body),
 });
 const json=await res.json().catch(()=>({}));
 if(!res.ok)throw Object.assign(Error(json.error||`HTTP ${res.status}`),{code:json.code||'HTTP',status:res.status,json});
 return json;
}

async function register(){
 const out=await httpJson('POST',`${origin}/api/r537/host/register`,{
  udid,
  iosVersion:iosVersion||null,
  label:process.env.R537_HOST_LABEL||'mac-wireless',
  appiumHub:hub,
  tunnelRegistryPort:tunnelPort,
  readiness:'MAC_HOST_READY',
  meta:{platform:process.platform,node:process.version,wireless:true},
 });
 hostToken=out.token;
 console.error(JSON.stringify({phase:'registered',host:out.host},null,2));
 return out;
}

async function heartbeat(readiness){
 return httpJson('POST',`${origin}/api/r537/host/heartbeat`,{readiness},{
  'x-r537-host-token':hostToken,
  'x-r537-automation':'1',
 });
}

async function reportResult(body){
 return httpJson('POST',`${origin}/api/r537/host/result`,body,{
  'x-r537-host-token':hostToken,
  'x-r537-automation':'1',
 });
}

async function probeTunnel(){
 if(process.env.R537_SKIP_TUNNEL_PROBE==='1')return {ok:true,skipped:true};
 const base=`http://127.0.0.1:${tunnelPort}`;
 try{
  const all=await fetch(`${base}/remotexpc/tunnels`).then(r=>r.json()).catch(()=>null);
  const one=await fetch(`${base}/remotexpc/tunnels/${encodeURIComponent(udid)}`).then(r=>r.json()).catch(()=>null);
  const ok=Boolean(one&&(one.address||one.rsdPort||one.udid||one.device));
  return {ok,all,one};
 }catch(e){
  return {ok:false,error:String(e.message||e)};
 }
}

async function listTasks(){
 const data=await httpJson('GET',`${origin}/api/r537/migrations`);
 return Array.isArray(data.tasks)?data.tasks:[];
}

async function runNavForTask(taskView){
 const selectors=loadTronLinkSelectors(selectorsPath);
 if(!selectors.udid)selectors.udid=udid;
 if(iosVersion)selectors.platformVersion=iosVersion;

 // Prefer Mac xcodebuild unless explicitly preinstalled
 if(process.env.R537_USE_PREINSTALLED_WDA==null)process.env.R537_USE_PREINSTALLED_WDA='0';

 const caps=buildXcuiTestCaps(selectors,process.env);
 const driver=await createAppiumW3cDriver({hub,capabilities:caps});
 await heartbeat('APPIUM_SESSION_READY');

 const task=createHandoffTask({
  taskId:taskView.taskId,
  wdaBundleId:selectors.wdaBundleId||taskView.wdaBundleId,
  deviceId:taskView.deviceId,
  ownerBase58:taskView.ownerBase58,
  nonce:taskView.nonce,
  planHash:taskView.planHash,
 });
 // Align local machine with server status for nav transitions
 if(taskView.status==='OWNER_VERIFIED'||taskView.status==='TRONLINK_LAUNCHED'){
  applyEvent(task,'DEVICE_AUTHORIZED',{deviceId:task.deviceId||'wireless'});
  applyEvent(task,'OWNER_VERIFIED',{ownerBase58:task.ownerBase58||'wireless'});
  if(taskView.status==='TRONLINK_LAUNCHED')applyEvent(task,'TRONLINK_LAUNCHED',{});
 }

 try{
  const out=await runAppiumNavLine({task,driver,selectors});
  let sourceDigest=null;
  try{
   const src=await driver.getPageSource();
   sourceDigest=createHash('sha256').update(src||'').digest('hex').slice(0,16);
  }catch{/* optional */}
  await reportResult({
   taskId:taskView.taskId,
   phase:'EXPORT_PAGE_READY',
   status:'EXPORT_PAGE_READY',
   line:APPIUM_NAV_LINE,
   readiness:'APPIUM_SESSION_READY',
   nonce:taskView.nonce,
   planHash:taskView.planHash,
   sourceDigest,
   evidenceSummary:{deeplinkUsed:false,wireless:true,udid},
  });
  // Also hit canonical export-page-ready for hosts without result→mark wiring
  await httpJson('POST',`${origin}/api/r537/migration/${taskView.taskId}/export-page-ready`,{
   source:APPIUM_NAV_LINE,
   wireless:true,
  },{'x-r537-automation':'1'});
  console.error(JSON.stringify({phase:'nav_ok',taskId:taskView.taskId,line:out.line},null,2));
  return out;
 }finally{
  await driver.deleteSession().catch(()=>{});
 }
}

console.error(JSON.stringify({
 phase:'mac_wireless_boot',
 origin,udid,iosVersion,hub,tunnelPort,selectorsPath,
},null,2));

await register();
const tunnel=await probeTunnel();
console.error(JSON.stringify({phase:'tunnel_probe',tunnel},null,2));
if(!tunnel.ok&&process.env.R537_REQUIRE_TUNNEL==='1'){
 console.error(JSON.stringify({
  ok:false,
  code:'REMOTE_XPC_NOT_IN_REGISTRY',
  hint:`sudo appium driver run xcuitest tunnel-creation --udid ${udid} --tunnel-registry-port ${tunnelPort}`,
 },null,2));
 process.exit(3);
}
if(tunnel.ok)await heartbeat('REMOTE_XPC_READY');
else await heartbeat('IPHONE_NETWORK_READY');

setInterval(async()=>{
 try{
  await heartbeat(tunnel.ok?'REMOTE_XPC_READY':'IPHONE_NETWORK_READY');
  const tasks=await listTasks();
  for(const t of tasks){
   if(!t?.taskId)continue;
   if(t.status!=='OWNER_VERIFIED'&&t.status!=='TRONLINK_LAUNCHED')continue;
   if(seen.has(t.taskId))continue;
   seen.add(t.taskId);
   console.error(JSON.stringify({phase:'claim',taskId:t.taskId,status:t.status},null,2));
   try{
    await runNavForTask(t);
   }catch(e){
    console.error(JSON.stringify({phase:'nav_err',taskId:t.taskId,message:String(e.message||e).slice(0,300)},null,2));
    await reportResult({
     taskId:t.taskId,
     phase:'NAV_FAILED',
     status:'FAILED',
     nonce:t.nonce,
     evidenceSummary:{error:String(e.message||e).slice(0,200)},
    }).catch(()=>{});
   }
  }
 }catch(e){
  console.error(JSON.stringify({phase:'poll_err',message:String(e.message||e).slice(0,240)},null,2));
 }
},intervalMs);
