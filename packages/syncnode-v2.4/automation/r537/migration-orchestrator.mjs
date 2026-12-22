/**
 * R5.37 closed-loop orchestrator — wires nav/clipboard/ECDH into existing Deposit + InitializeOnly.
 * Does not modify PASSWORD_V1. Does not enable broadcast. Does not clear R5.36 Nile markers.
 */
import {createHash} from 'node:crypto';
import {applyEvent,assertNotExpired,createHandoffTask,publicTaskView} from './handoff-state.mjs';
import {markExportCopyConfirmed} from './authorized-export-gate.mjs';
import {runNavOnlyExportNavigation} from './export-navigation.mjs';
import {captureAuthorizedClipboardByTransport} from './clipboard-bridge.mjs';
import {CLIPBOARD_TRANSPORT} from './clipboard-decode.mjs';
import {validateV3InMemory} from './v3-memory-validator.mjs';
import {encryptAuthorizedV3Envelope} from './ecdh-deposit-client.mjs';
import {inspect} from '../../../sync-node-tron/scripts/unified-workflow/migration-v3.mjs';
import {hexAddress} from '../../../sync-node-tron/scripts/unified-workflow/policy.mjs';

/**
 * @param {object} deps
 */
export function createMigrationOrchestrator(deps={}){
 const {
  postDepositInitializeOnly=null,
  ownerVault=null,
 }=deps;

 function authorizeDevice(task,{deviceId}){
  assertNotExpired(task);
  if(typeof deviceId!=='string'||!/^[0-9a-f]{64}$/.test(deviceId)){
   throw Object.assign(Error('deviceId required'),{code:'DEVICE_ID'});
  }
  applyEvent(task,'DEVICE_AUTHORIZED',{deviceId});
  return publicTaskView(task);
 }

 function verifyOwner(task,{ownerBase58,ownerHex41}){
  assertNotExpired(task);
  if(!ownerBase58&&!ownerHex41)throw Object.assign(Error('owner required'),{code:'OWNER_REQUIRED'});
  applyEvent(task,'OWNER_VERIFIED',{ownerBase58:ownerBase58||null,ownerHex41:ownerHex41||null});
  return publicTaskView(task);
 }

 async function runNavigation(task,{driver,selectors,expectedOwnerBase58=null}={}){
  assertNotExpired(task);
  if(task.status!=='OWNER_VERIFIED'&&task.status!=='TRONLINK_LAUNCHED'){
   throw Object.assign(Error('OWNER_VERIFIED required before nav'),{code:'HANDOFF_TRANSITION',status:task.status});
  }
  const out=await runNavOnlyExportNavigation({
   driver,selectors,task,
   expectedOwnerBase58:expectedOwnerBase58||task.ownerBase58,
  });
  return {...publicTaskView(task),nav:out};
 }

 /**
  * Mark export screen ready (Appium NAV_ONLY source=APPIUM_XCUITEST_ACTIVATE_APP).
  * Holder still enters TronLink password and copies V3; PWA paste is a separate step.
  */
 function markExportPageReady(task,{source='APPIUM_XCUITEST_ACTIVATE_APP'}={}){
  assertNotExpired(task);
  if(task.status==='OWNER_VERIFIED')applyEvent(task,'TRONLINK_LAUNCHED',{source});
  if(task.status==='TRONLINK_LAUNCHED')applyEvent(task,'EXPORT_PAGE_READY',{source,NAV_ONLY_COMPLETE:true});
  if(task.status!=='EXPORT_PAGE_READY'&&task.status!=='OWNER_EXPORT_CONFIRMED'){
   throw Object.assign(Error('EXPORT_PAGE_READY required'),{code:'HANDOFF_TRANSITION',status:task.status});
  }
  return publicTaskView(task);
 }

 function confirmOwnerExport(task){
  assertNotExpired(task);
  applyEvent(task,'OWNER_EXPORT_CONFIRMED',{source:'HOLDER'});
  return publicTaskView(task);
 }

 function confirmCopy(task){
  assertNotExpired(task);
  markExportCopyConfirmed(task,applyEvent);
  return publicTaskView(task);
 }

 async function receiveV3(task,{driver,transport=CLIPBOARD_TRANSPORT.REMOTE_XPC,caps=null,once=false,onceToken=null}={}){
  assertNotExpired(task);
  if(!task.wdaBundleId&&transport===CLIPBOARD_TRANSPORT.WDA_FOREGROUND){
   throw Object.assign(Error('wdaBundleId required for WDA path'),{code:'WDA_BUNDLE_REQUIRED'});
  }
  if(once||task.clipboardOnce){
   const {readClipboardOnce}=await import('./clipboard-once-reader.mjs');
   if(!task.clipboardOnce){
    const {authorizeClipboardOnce}=await import('./clipboard-consent-gate.mjs');
    authorizeClipboardOnce(task,{source:'RECEIVE_V3_AUTO',transportPreferred:transport});
   }
   const out=await readClipboardOnce({driver,task,caps,transport,onceToken});
   inspect(out.capture.buffer.toString('utf8'));
   return {task:publicTaskView(task),capture:out.capture,hybrid:out};
  }
  const cap=await captureAuthorizedClipboardByTransport(driver,task,transport,{caps:caps||{}});
  validateV3InMemory(cap.buffer,{expectedOwnerBase58:task.ownerBase58||undefined});
  inspect(cap.buffer.toString('utf8'));
  if(task.status==='V3_RECEIVED')applyEvent(task,'V3_VALIDATED',{digestPrefix:cap.digestSha256.slice(0,12)});
  return {task:publicTaskView(task),capture:cap};
 }

 /**
  * Build ECDH upload for existing Deposit session (host signs/commits via /api/owner-backup/deposit/*).
  */
 function buildEcdhUpload(task,{serverPublicKey,session,keystoreUtf8,password}){
  assertNotExpired(task);
  if(task.status!=='V3_VALIDATED'){
   throw Object.assign(Error('V3_VALIDATED required'),{code:'HANDOFF_TRANSITION',status:task.status});
  }
  let buf=Buffer.isBuffer(keystoreUtf8)?Buffer.from(keystoreUtf8):Buffer.from(String(keystoreUtf8),'utf8');
  try{
   const out=encryptAuthorizedV3Envelope({
    serverPublicKey,
    session,
    keystoreUtf8:buf,
    password,
    task,
   });
   return {task:publicTaskView(task),upload:out.upload,digestSha256:out.digestSha256};
  }finally{
   buf.fill(0);
  }
 }

 /**
  * r537TaskId is outside the device signature — bind Deposit deviceId/owner to the target task
  * before any state advance (prevents cross-task association).
  */
 function assertDepositTaskBinding(task,depositResult={}){
  if(depositResult.deposited!==true)return;
  if(typeof depositResult.deviceId!=='string'||!/^[0-9a-f]{64}$/.test(depositResult.deviceId)){
   throw Object.assign(Error('deposit deviceId required for r537 binding'),{code:'R537_TASK_BINDING'});
  }
  if(typeof depositResult.ownerAddress!=='string'){
   throw Object.assign(Error('deposit ownerAddress required for r537 binding'),{code:'R537_TASK_BINDING'});
  }
  if(typeof task.deviceId!=='string'||!/^[0-9a-f]{64}$/.test(task.deviceId)){
   throw Object.assign(Error('r537 task missing deviceId'),{code:'R537_TASK_BINDING'});
  }
  if(task.deviceId!==depositResult.deviceId){
   throw Object.assign(Error('r537 task deviceId mismatch'),{code:'R537_TASK_BINDING'});
  }
  let expectedOwner=null;
  if(typeof task.ownerHex41==='string'&&task.ownerHex41){
   try{expectedOwner=hexAddress(task.ownerHex41);}catch{expectedOwner=null;}
  }
  if(!expectedOwner&&typeof task.ownerBase58==='string'&&task.ownerBase58){
   try{expectedOwner=hexAddress(task.ownerBase58);}catch{expectedOwner=null;}
  }
  if(!expectedOwner){
   throw Object.assign(Error('r537 task missing resolvable owner'),{code:'R537_TASK_BINDING'});
  }
  let depositOwner;
  try{depositOwner=hexAddress(depositResult.ownerAddress);}
  catch{
   throw Object.assign(Error('deposit ownerAddress invalid'),{code:'R537_TASK_BINDING'});
  }
  if(depositOwner!==expectedOwner){
   throw Object.assign(Error('r537 task owner mismatch'),{code:'R537_TASK_BINDING'});
  }
 }

 /**
  * Private-key ECDH Deposit never passes V3 paste — bridge legal handoff events to V3_VALIDATED
  * so the same Deposit → InitializeOnly → KeyVault path can continue.
  */
 function bridgePrivateKeyImportToValidated(task,depositResult={}){
  const detail={
   source:'PRIVATE_KEY_DEPOSIT',
   digestPrefix:depositResult.backupHash?String(depositResult.backupHash).slice(0,12):null,
  };
  const path=[
   ['OWNER_VERIFIED','TRONLINK_LAUNCHED'],
   ['TRONLINK_LAUNCHED','EXPORT_PAGE_READY'],
   ['EXPORT_PAGE_READY','OWNER_EXPORT_CONFIRMED'],
   ['OWNER_EXPORT_CONFIRMED','V3_RECEIVED'],
   ['V3_RECEIVED','V3_VALIDATED'],
  ];
  let guard=0;
  while(task.status!=='V3_VALIDATED'&&guard++<8){
   const edge=path.find(([from])=>from===task.status);
   if(!edge){
    throw Object.assign(
     Error(`PRIVATE_KEY deposit cannot bridge from ${task.status}`),
     {code:'HANDOFF_TRANSITION',status:task.status},
    );
   }
   applyEvent(task,edge[1],detail);
  }
 }

 /**
  * After Windows Deposit commit succeeded (and optional auto InitializeOnly kick).
  */
 async function maybeCompleteInitializeOnly(task,depositResult={}){
  if(task.status!=='OWNER_ADDRESS_VERIFIED')return;
  // Only advance after InitializeOnly actually committed — AWAITING_PHONE must not look complete.
  if(depositResult.initializeOnlyComplete===true){
   applyEvent(task,'INITIALIZE_ONLY_COMPLETE',{autoStatus:depositResult.autoInitializeOnly?.status||'EXTERNAL'});
   return;
  }
  if(postDepositInitializeOnly&&depositResult.deviceId&&depositResult.backupHash&&depositResult.ownerAddress){
   const kick=await postDepositInitializeOnly.kick({
    deviceId:depositResult.deviceId,
    backupHash:depositResult.backupHash,
    ownerAddress:depositResult.ownerAddress,
   });
   if(kick?.status==='COMMITTED'){
    applyEvent(task,'INITIALIZE_ONLY_COMPLETE',{autoStatus:'COMMITTED'});
   }
   // AWAITING_PHONE / ISSUE_FAILED / null: remain OWNER_ADDRESS_VERIFIED (phone DeviceApproval still required).
  }
 }

 async function onDepositCommitted(task,depositResult={}){
  assertNotExpired(task);
  assertDepositTaskBinding(task,depositResult);

  // Re-entry after DeviceApproval / retry kick: already past deposit verify.
  if(
   task.status==='OWNER_ADDRESS_VERIFIED'
   ||task.status==='INITIALIZE_ONLY_COMPLETE'
   ||task.status==='OWNER_KEYVAULT_INITIALIZED'
   ||task.status==='OWNER_KEYVAULT_READY'
  ){
   await maybeCompleteInitializeOnly(task,depositResult);
   return publicTaskView(task);
  }

  // Official private-key path: Windows already verified deriveAddress(P)==Owner and wrote dual files.
  const preV3=[
   'OWNER_VERIFIED','TRONLINK_LAUNCHED','EXPORT_PAGE_READY','OWNER_EXPORT_CONFIRMED','V3_RECEIVED',
  ];
  if(
   depositResult.deposited===true
   &&depositResult.importMode==='PRIVATE_KEY'
   &&preV3.includes(task.status)
  ){
   bridgePrivateKeyImportToValidated(task,depositResult);
  }
  // PWA browser WebCrypto Deposit reaches V3_VALIDATED then commits — mark ECDH complete from verified deposit.
  if(task.status==='V3_VALIDATED'&&depositResult.deposited===true){
   applyEvent(task,'ECDH_DEPOSIT_COMPLETE',{
    source:depositResult.importMode==='PRIVATE_KEY'?'PRIVATE_KEY_DEPOSIT':'PWA_OR_HOST_DEPOSIT',
    digestPrefix:depositResult.backupHash?String(depositResult.backupHash).slice(0,12):null,
   });
  }
  if(task.status!=='ECDH_DEPOSIT_COMPLETE'&&task.status!=='DEPOSIT_VERIFIED'){
   throw Object.assign(Error('ECDH_DEPOSIT_COMPLETE required before deposit verify'),{code:'HANDOFF_TRANSITION',status:task.status});
  }
  if(task.status==='ECDH_DEPOSIT_COMPLETE'){
   applyEvent(task,'DEPOSIT_VERIFIED',{backupHash:depositResult.backupHash?String(depositResult.backupHash).slice(0,12):null});
  }
  if(task.status==='DEPOSIT_VERIFIED'&&(depositResult.ownerAddress||depositResult.initializeOnlyComplete===true)){
   applyEvent(task,'OWNER_ADDRESS_VERIFIED',{});
  }
  await maybeCompleteInitializeOnly(task,depositResult);
  return publicTaskView(task);
 }

 function syncVaultReady(task,{evidenceWriter=null}={}){
  const st=typeof ownerVault?.status==='function'?ownerVault.status():null;
  const ready=st?.configured===true&&st?.authMode==='PASSWORD_V1';
  if(!ready)return {task:publicTaskView(task),OWNER_KEYVAULT_READY:false,vaultConfigured:false};

  if(task.status==='INITIALIZE_ONLY_COMPLETE')applyEvent(task,'OWNER_KEYVAULT_INITIALIZED',{});
  if(task.status==='OWNER_KEYVAULT_INITIALIZED'){
   applyEvent(task,'OWNER_KEYVAULT_READY',{});
   evidenceWriter?.({
    event:'R537_OWNER_KEYVAULT_READY',
    taskId:task.taskId,
    OWNER_KEYVAULT_READY:true,
    authMode:'PASSWORD_V1',
    note:'R5.37 channel evidence; does not rewrite R5.36 Nile PRODUCTION_E2E_SUCCESS',
   });
  }
  return {
   task:publicTaskView(task),
   OWNER_KEYVAULT_READY:task.status==='OWNER_KEYVAULT_READY',
   vaultConfigured:true,
  };
 }

 return {
  createTask:(seed)=>createHandoffTask(seed),
  authorizeDevice,
  verifyOwner,
  runNavigation,
  markExportPageReady,
  confirmOwnerExport,
  confirmCopy,
  receiveV3,
  buildEcdhUpload,
  onDepositCommitted,
  assertDepositTaskBinding,
  syncVaultReady,
  view:publicTaskView,
  CLIPBOARD_TRANSPORT,
 };
}

export function validateAndMarkReceived(task,keystoreUtf8){
 assertNotExpired(task);
 if(task.status!=='OWNER_EXPORT_CONFIRMED'){
  throw Object.assign(Error('OWNER_EXPORT_CONFIRMED required'),{code:'HANDOFF_TRANSITION'});
 }
 if(!task.exportConfirmed)markExportCopyConfirmed(task,applyEvent);
 const v=validateV3InMemory(keystoreUtf8,{expectedOwnerBase58:task.ownerBase58||undefined});
 applyEvent(task,'V3_RECEIVED',{digestPrefix:v.digestSha256.slice(0,12),transport:CLIPBOARD_TRANSPORT.PWA_CLIPBOARD});
 applyEvent(task,'V3_VALIDATED',{digestPrefix:v.digestSha256.slice(0,12)});
 return {digestSha256:v.digestSha256,task:publicTaskView(task)};
}

export function digestOf(text){
 return createHash('sha256').update(text,'utf8').digest('hex');
}
