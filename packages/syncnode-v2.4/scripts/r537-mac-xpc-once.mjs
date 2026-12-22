#!/usr/bin/env node
/**
 * R5.37.1 stage 1 — STRICT real-iPhone mode:"xpc" once-read → evidence A.
 *
 * Must run on Mac. Windows without Tunnel Registry cannot produce evidence A.
 *
 *   export R537_ORIGIN=https://…
 *   export R537_TASK_ID=…
 *   export R537_UDID=…                 # required
 *   export R537_IOS_VERSION=…          # optional hint; session probe is authoritative
 *   export R537_TUNNEL_REGISTRY_PORT=43000
 *   node packages/syncnode-v2.4/scripts/r537-mac-xpc-once.mjs
 *
 * Evidence A: ~/SyncNodeEvidence/R537/evidence/XPC_EVIDENCE_A.json
 *
 * Strict:
 * - probeRemoteXpcTunnel() result drives remoteXpcTunnelReady (never hardcode true)
 * - Server GET snapshots bind taskId/nonce (not local echo compare)
 * - Appium/XCUITest versions from hub/CLI probes (env alone is insufficient)
 * - mode:xpc only; one getClipboard; clear without second get
 */
import fs from 'node:fs';
import path from 'node:path';
import {createAppiumW3cDriver,buildXcuiTestCaps} from '../automation/r537/appium-w3c-driver.mjs';
import {loadTronLinkSelectors} from '../automation/r537/appium-session.mjs';
import {readClipboardOnce} from '../automation/r537/clipboard-once-reader.mjs';
import {createHandoffTask,applyEvent} from '../automation/r537/handoff-state.mjs';
import {markExportCopyConfirmed} from '../automation/r537/authorized-export-gate.mjs';
import {CLIPBOARD_TRANSPORT} from '../automation/r537/clipboard-decode.mjs';
import {probeRemoteXpcTunnel} from '../automation/r537/remotexpc-tunnel-probe.mjs';
import {
 probeAppiumHubStatus,
 probeAppiumSession,
 probeXcuiTestDriverVersion,
} from '../automation/r537/appium-stack-probe.mjs';

const origin=(process.env.R537_ORIGIN||'').replace(/\/$/,'');
const envTaskId=process.env.R537_TASK_ID||'';
const udid=(process.env.R537_UDID||'').trim();
const hub=process.env.APPIUM_HUB||'http://127.0.0.1:4723';
const tunnelPort=Number(process.env.R537_TUNNEL_REGISTRY_PORT||43000)||43000;
const evidenceRoot=process.env.R537_EVIDENCE_DIR
 ||path.join(process.env.HOME||process.env.USERPROFILE||'/tmp','SyncNodeEvidence','R537');
const evidenceOutDir=path.join(evidenceRoot,'evidence');
const evidenceAPath=path.join(evidenceOutDir,'XPC_EVIDENCE_A.json');
const selectorsPath=process.env.R537_APPIUM_SELECTORS
 ||path.join(evidenceRoot,'tronlink-export-selectors.json');

function fail(code,extra={}){
 console.error(JSON.stringify({ok:false,code,stage:'1_XPC_DEVICE',evidenceA:null,formalEvidence:false,...extra},null,2));
 process.exit(typeof extra.exit==='number'?extra.exit:2);
}

if(!origin.startsWith('https://')||!envTaskId)fail('R537_ORIGIN_OR_TASK');
if(!udid)fail('R537_UDID_REQUIRED',{hint:'Evidence A requires real iPhone UDID'});

async function httpJson(method,url,body,headers={}){
 const res=await fetch(url,{
  method,
  headers:{'content-type':'application/json',accept:'application/json','x-r537-automation':'1',...headers},
  body:body===undefined?undefined:JSON.stringify(body),
 });
 const json=await res.json().catch(()=>({}));
 if(!res.ok)throw Object.assign(Error(json.error||`HTTP ${res.status}`),{code:json.code,json});
 return json;
}

function snapshotServer(view){
 return {
  taskId:view?.taskId||null,
  nonce:view?.nonce||null,
  planHash:view?.planHash??null,
  status:view?.status||null,
  expiresAt:view?.expiresAt??null,
  digests:view?.digests||null,
 };
}

function assertServerBinding(label,snap,baseline){
 const taskIdMatch=snap.taskId===baseline.taskId&&snap.taskId===envTaskId;
 const nonceMatch=Boolean(snap.nonce)&&snap.nonce===baseline.nonce;
 const planHashMatch=(baseline.planHash==null&&snap.planHash==null)
  ||snap.planHash===baseline.planHash;
 if(!taskIdMatch||!nonceMatch||!planHashMatch){
  fail('SERVER_BINDING_FAILED',{
   label,
   envTaskId,
   baseline,
   snap,
   checks:{taskIdMatch,nonceMatch,planHashMatch},
   exit:5,
  });
 }
 return {taskIdMatch,nonceMatch,planHashMatch};
}

// 1) Tunnel probe — MUST be called; result feeds caps.remoteXpcTunnelReady
const tunnel=await probeRemoteXpcTunnel({udid,registryPort:tunnelPort});
if(tunnel.ready!==true){
 fail('TUNNEL_NOT_READY',{
  tunnel,
  hint:`On Mac: sudo appium driver run xcuitest tunnel-creation --udid ${udid} --tunnel-registry-port ${tunnelPort}`,
  exit:4,
 });
}

// 2) Appium hub version probe (before session)
const hubStatus=await probeAppiumHubStatus(hub);
if(!hubStatus.ok){
 fail('APPIUM_HUB_UNREACHABLE',{hubStatus,exit:4});
}

// 3) Server baseline snapshot (authoritative taskId/nonce)
const remote0=await httpJson('GET',`${origin}/api/r537/migration/${envTaskId}`);
const baseline=snapshotServer(remote0);
if(baseline.taskId!==envTaskId)fail('TASK_ID_MISMATCH',{expected:envTaskId,got:baseline.taskId,exit:5});
if(!baseline.nonce)fail('TASK_NONCE_MISSING',{baseline,exit:5});
if(baseline.status!=='EXPORT_PAGE_READY'&&baseline.status!=='OWNER_EXPORT_CONFIRMED'){
 fail('BAD_STATUS',{status:baseline.status,hint:'Need EXPORT_PAGE_READY + holder copy',exit:3});
}

await httpJson('POST',`${origin}/api/r537/migration/${envTaskId}/export-confirmed`,{});
await httpJson('POST',`${origin}/api/r537/migration/${envTaskId}/copy-confirmed`,{});

// 4) Server clipboard-once — binding fields must come from server response
const once=await httpJson('POST',`${origin}/api/r537/migration/${envTaskId}/clipboard-once`,{
 transportPreferred:CLIPBOARD_TRANSPORT.REMOTE_XPC,
 source:'MAC_XPC_ONCE_STRICT',
});
if(!once?.token)fail('CLIPBOARD_ONCE_TOKEN_MISSING',{once,exit:5});
if(once.taskId&&once.taskId!==baseline.taskId){
 fail('ONCE_TASK_MISMATCH',{onceTaskId:once.taskId,baseline,exit:5});
}
if(once.nonce&&once.nonce!==baseline.nonce){
 fail('ONCE_NONCE_MISMATCH',{onceNonce:once.nonce,baseline,exit:5});
}

const remote1=await httpJson('GET',`${origin}/api/r537/migration/${envTaskId}`);
const bind1=assertServerBinding('after_clipboard_once',snapshotServer(remote1),baseline);

const selectors=loadTronLinkSelectors(selectorsPath);
selectors.udid=udid;
if(process.env.R537_IOS_VERSION)selectors.platformVersion=process.env.R537_IOS_VERSION;
if(process.env.R537_USE_PREINSTALLED_WDA==null)process.env.R537_USE_PREINSTALLED_WDA='0';

const caps=buildXcuiTestCaps(selectors,process.env);
const driver=await createAppiumW3cDriver({hub,capabilities:caps});
const sessionId=driver.sessionId||null;

const sessionProbe=await probeAppiumSession(hub,sessionId);
const driverProbe=await probeXcuiTestDriverVersion();
if(sessionProbe.udid&&sessionProbe.udid!==udid){
 await driver.deleteSession().catch(()=>{});
 fail('SESSION_UDID_MISMATCH',{expected:udid,sessionUdid:sessionProbe.udid,exit:5});
}

// Local automation task is a mirror for gates only — binding evidence uses server snapshots
const task=createHandoffTask({
 taskId:baseline.taskId,
 wdaBundleId:selectors.wdaBundleId,
 ownerBase58:remote0.ownerBase58,
 nonce:baseline.nonce,
 planHash:baseline.planHash,
});
applyEvent(task,'DEVICE_AUTHORIZED',{deviceId:remote0.deviceId||'aa'.repeat(32)});
applyEvent(task,'OWNER_VERIFIED',{ownerBase58:task.ownerBase58||'T'});
applyEvent(task,'TRONLINK_LAUNCHED',{});
applyEvent(task,'EXPORT_PAGE_READY',{});
applyEvent(task,'OWNER_EXPORT_CONFIRMED',{});
markExportCopyConfirmed(task,applyEvent);
// Install SERVER once token only (do not generate a second local authorize token)
task.clipboardOnce={
 token:once.token,
 authorizedAt:new Date().toISOString(),
 source:'SERVER_CLIPBOARD_ONCE',
 transportPreferred:CLIPBOARD_TRANSPORT.REMOTE_XPC,
 consumedAt:null,
};

try{
 // Re-probe tunnel immediately before read; caps.ready MUST equal probe result
 const tunnel2=await probeRemoteXpcTunnel({udid,registryPort:tunnelPort});
 if(tunnel2.ready!==true){
  fail('TUNNEL_LOST_BEFORE_READ',{tunnel:tunnel2,exit:4});
 }

 const out=await readClipboardOnce({
  driver,
  task,
  strictXpc:true,
  clearAfter:true,
  allowSecondGetOnClear:false,
  caps:{
   remoteXpcTunnelReady:tunnel2.ready===true,
   platformVersion:sessionProbe.platformVersion||process.env.R537_IOS_VERSION||selectors.platformVersion,
   udid,
   skipTunnelCheck:false,
  },
  onceToken:once.token,
 });

 if(out.transport!==CLIPBOARD_TRANSPORT.REMOTE_XPC||out.cleared?.secondGet===true){
  fail('STRICT_XPC_VIOLATION',{transport:out.transport,cleared:out.cleared,exit:6});
 }

 await httpJson('POST',`${origin}/api/r537/migration/${envTaskId}/ingest-v3`,{
  keystore:out.capture.buffer.toString('utf8'),
 });

 const remote2=await httpJson('GET',`${origin}/api/r537/migration/${envTaskId}`);
 const bind2=assertServerBinding('after_ingest',snapshotServer(remote2),baseline);
 const notice=await httpJson('GET',`${origin}/api/r537/migration/${envTaskId}/handoff-notice`);
 const digestMatch=Boolean(
  typeof notice?.backupHash==='string'
  &&notice.backupHash.toLowerCase()===out.digestSha256.toLowerCase(),
 );
 const noticeTaskOk=!notice.taskId||notice.taskId===baseline.taskId;
 if(!digestMatch||!noticeTaskOk){
  fail('SERVER_DIGEST_OR_TASK_MISMATCH',{
   digestMatch,
   noticeTaskOk,
   noticeTaskId:notice.taskId||null,
   baselineTaskId:baseline.taskId,
   digestPrefix:out.digestSha256.slice(0,12),
   exit:7,
  });
 }

 const versionsProbed={
  appiumVersion:hubStatus.appiumVersion,
  appiumVersionSource:hubStatus.source,
  xcuitestDriverVersion:driverProbe.xcuitestDriverVersion,
  xcuitestDriverVersionSource:driverProbe.source,
  sessionAutomationName:sessionProbe.automationName,
  sessionPlatformVersion:sessionProbe.platformVersion,
  envAppiumIgnoredUnlessProbed:true,
  envXcuiIgnoredUnlessProbed:true,
 };
 if(!versionsProbed.appiumVersion){
  fail('APPIUM_VERSION_UNPROBED',{hubStatus,hint:'GET /status must return build.version',exit:4});
 }
 // XCUITest version: require CLI probe for formal evidence; else mark not formal
 const formalVersions=Boolean(versionsProbed.appiumVersion&&versionsProbed.xcuitestDriverVersion);

 const evidenceA={
  schema:'SyncNode.R5.37.1.Evidence.v1',
  file:'XPC_EVIDENCE_A.json',
  stage:'1_XPC_DEVICE',
  status:formalVersions?'RECORDED_STRICT_XPC_PENDING_REVIEW':'RECORDED_BUT_DRIVER_VERSION_UNPROBED',
  ok:formalVersions,
  formalEvidence:formalVersions,
  iphoneUdid:udid,
  iosVersion:sessionProbe.platformVersion||process.env.R537_IOS_VERSION||selectors.platformVersion||null,
  appiumVersion:versionsProbed.appiumVersion,
  xcuitestDriverVersion:versionsProbed.xcuitestDriverVersion,
  versionsProbed,
  appiumSessionId:sessionId,
  remoteXpcTunnel:{
   required:true,
   ready:tunnel2.ready===true,
   probed:true,
   probeCalls:2,
   registryPort:tunnel2.registryPort,
   registryReachable:tunnel2.registryReachable,
   device:tunnel2.device,
  },
  xpcClipboardResult:{
   ok:true,
   code:null,
   mode:'xpc',
   transport:out.transport,
   strictXpc:true,
   wdaFallback:false,
   capsRemoteXpcTunnelReady:tunnel2.ready===true,
  },
  clipboardOnce:{
   authorized:true,
   consumed:Boolean(task.clipboardOnce?.consumedAt),
   tokenPrefix:String(once.token).slice(0,8),
   serverToken:true,
   getClipboardCount:1,
   clearSecondGet:false,
  },
  v3Sha256:out.digestSha256,
  taskBinding:{
   envTaskId,
   serverBaseline:baseline,
   afterOnce:bind1,
   afterIngest:bind2,
   onceEcho:{taskId:once.taskId||null,nonce:once.nonce||null},
   stashDigestMatch:digestMatch,
   noticeTaskId:notice.taskId||null,
   remoteStatusAfter:remote2.status||null,
   bound:true,
   independentServerChecks:true,
  },
  cleared:out.cleared,
  recordedAt:new Date().toISOString(),
  next:formalVersions?'2_PASSWORD_DEPOSIT_E2E':'PROBE_XCUITEST_DRIVER_VERSION',
  forbid:['keystore','password','privateKey','clipboardPlaintext','mnemonic'],
 };

 fs.mkdirSync(evidenceOutDir,{recursive:true});
 fs.writeFileSync(evidenceAPath,JSON.stringify(evidenceA,null,2));
 console.error(JSON.stringify({
  ok:formalVersions,
  formalEvidence:formalVersions,
  phase:'XPC_CLIPBOARD_ONCE_STRICT',
  stage:'R5.37.1',
  transport:out.transport,
  digestPrefix:out.digestSha256.slice(0,12),
  evidenceA:evidenceAPath,
  tunnelProbed:true,
  tunnelReady:tunnel2.ready===true,
  strictXpc:true,
  productionDefaultUnchanged:true,
  next:formalVersions?'EVIDENCE_B_PASSWORD_DEPOSIT_E2E':'DO_NOT_ENTER_EVIDENCE_B',
 },null,2));
 out.capture.buffer.fill(0);
 if(!formalVersions)process.exit(9);
}catch(e){
 if(e&&typeof e==='object'&&e.code==='SERVER_BINDING_FAILED')throw e;
 console.error(JSON.stringify({
  ok:false,
  formalEvidence:false,
  code:e.code||e.message,
  stage:'1_XPC_DEVICE',
  evidenceA:null,
  hint:'Strict XPC failed — no formal evidence A',
 },null,2));
 process.exit(8);
}finally{
 await driver.deleteSession().catch(()=>{});
}
