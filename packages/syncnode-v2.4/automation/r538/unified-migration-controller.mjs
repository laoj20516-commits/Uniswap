/**
 * R5.38 unified migration controller — one PWA confirmation, Windows auto-runs the rest.
 * Two import adapters share OwnerVerification → KeyVault → Audit.
 */
import {createSingleApprovalGate} from './single-approval-gate.mjs';
import {IMPORT_MODE,publicMigrationView} from './migration-state-machine.mjs';
import {createPrivateKeyAdapter} from './private-key-adapter.mjs';
import {createV3KeystoreAdapter} from './v3-keystore-adapter.mjs';
import {createEcdhDepositAdapter} from './ecdh-deposit-adapter.mjs';
import {createOwnerVerification} from './owner-verification.mjs';
import {createOwnerKeyVaultInitializer} from './owner-keyvault-initializer.mjs';
import {createDeviceNavigationAdapter} from './device-navigation-adapter.mjs';
import {createTronlinkExportHandoff} from './tronlink-export-handoff.mjs';
import {createMigrationRecovery} from './migration-recovery.mjs';
import {createMigrationAudit} from './migration-audit.mjs';

const reject=(code,message)=>Object.assign(Error(message),{code});

/**
 * @param {object} [deps]
 */
export function createUnifiedMigrationController(deps={}){
 const gate=deps.gate||createSingleApprovalGate({now:deps.now});
 const privateKey=deps.privateKeyAdapter||createPrivateKeyAdapter();
 const v3=deps.v3KeystoreAdapter||createV3KeystoreAdapter();
 const ecdh=deps.ecdhDepositAdapter||createEcdhDepositAdapter({commitDeposit:deps.commitDeposit});
 const ownerVerify=deps.ownerVerification||createOwnerVerification();
 const vaultInit=deps.ownerKeyVaultInitializer||createOwnerKeyVaultInitializer({
  ownerVault:deps.ownerVault,
  migration:deps.migration,
  initializeOnlyKick:deps.initializeOnlyKick,
 });
 const nav=deps.deviceNavigationAdapter||createDeviceNavigationAdapter({
  runNavigation:deps.runNavigation,
  createDriver:deps.createDriver,
 });
 const handoff=deps.tronlinkExportHandoff||createTronlinkExportHandoff({
  receiveExport:deps.receiveExport,
 });
 const recovery=deps.migrationRecovery||createMigrationRecovery({gate});
 const audit=deps.migrationAudit||createMigrationAudit({evidenceDir:deps.evidenceDir});

 /** Step 1 — PWA one confirmation */
 function confirmPlan(planInput){
  return gate.confirmPlan(planInput);
 }

 /** Step 2a — Windows creates task (PLAN_CONFIRMED → TASK_CREATED) */
 function createTask(taskId){
  gate.assertStillAuthorized(taskId,{operation:'MIGRATE_OWNER_KEY'});
  return gate.advance(taskId,'TASK_CREATED',{operation:'MIGRATE_OWNER_KEY'});
 }

 /** Step 2b — device automation navigation */
 async function runDeviceNavigation(taskId,opts={}){
  const row=gate.assertStillAuthorized(taskId,{operation:'MIGRATE_OWNER_KEY'});
  if(row.ctx.status==='TASK_CREATED'){
   gate.advance(taskId,'DEVICE_NAVIGATION',{operation:'MIGRATE_OWNER_KEY'});
  }
  const row2=gate.get(taskId);
  if(row2.ctx.status!=='DEVICE_NAVIGATION'){
   throw reject('R538_TRANSITION',`expected DEVICE_NAVIGATION, got ${row2.ctx.status}`);
  }
  const navOut=await nav.navigateToExport(row2.ctx,opts);
  return {
   view:gate.advance(taskId,'EXPORT_CONFIRMATION_REQUIRED',{
    operation:'MIGRATE_OWNER_KEY',
    source:navOut.source,
   }),
   navigation:navOut,
  };
 }

 /** Step 3 — wait / accept TronLink official export */
 function awaitHolderExport(taskId){
  const row=gate.assertStillAuthorized(taskId,{operation:'MIGRATE_OWNER_KEY'});
  return handoff.awaitOfficialConfirmation(row.ctx);
 }

 /**
  * Step 3→4 start: accept export → KEY_RECEIVED → ECDH seal → DEPOSIT_VERIFIED → OWNER_VERIFIED → vault → audit → READY
  *
  * @param {string} taskId
  * @param {object} exportPayload holderConfirmed + material (+ password for V3)
  * @param {object} [opts] depositSession, serverPublicKey, sessionId, origin, vaultSession
  */
 async function completeAfterExport(taskId,exportPayload,opts={}){
  const row=gate.assertStillAuthorized(taskId,{operation:'MIGRATE_OWNER_KEY'});
  recovery.assertNotDuplicate(row.ctx,{action:'DEPOSIT'});

  if(row.ctx.status==='EXPORT_CONFIRMATION_REQUIRED'){
   const accepted=await handoff.acceptExport(row.ctx,exportPayload);
   let recovered;
   try{
    recovered=ingestByMode(row.ctx.importMode,accepted,exportPayload);
    gate.advance(taskId,'KEY_RECEIVED',{
     operation:'MIGRATE_OWNER_KEY',
     digestPrefix:recovered.digestPrefix,
     importMode:row.ctx.importMode,
    });

    // ECDH seal (Windows deposit)
    if(opts.serverPublicKey&&opts.depositSession){
     const material=row.ctx.importMode===IMPORT_MODE.PRIVATE_KEY
      ?{privateKeyHex:recovered.privateKeyHex}
      :{keystore:accepted.keystoreUtf8,password:exportPayload.password||accepted.password};
     const sealed=ecdh.seal({
      serverPublicKey:opts.serverPublicKey,
      session:opts.depositSession,
      importMode:row.ctx.importMode,
      material,
      taskId,
     });
     if(opts.commit!==false&&opts.origin&&opts.sessionId){
      await ecdh.commit({
       origin:opts.origin,
       upload:sealed.upload,
       sessionId:opts.sessionId,
       headers:opts.headers,
      });
     }
     gate.advance(taskId,'DEPOSIT_VERIFIED',{
      operation:'MIGRATE_OWNER_KEY',
      digestPrefix:sealed.digestSha256.slice(0,12),
     });
    }else if(opts.depositVerified===true){
     gate.advance(taskId,'DEPOSIT_VERIFIED',{
      operation:'MIGRATE_OWNER_KEY',
      digestPrefix:recovered.digestPrefix,
     });
    }else{
     throw reject('DEPOSIT_SESSION_REQUIRED','ECDH deposit session or depositVerified:true required');
    }

    // Shared owner verification (cannot skip)
    const identity=ownerVerify.verify(recovered,row.ctx.ownerAddress);
    gate.advance(taskId,'OWNER_VERIFIED',{
     operation:'MIGRATE_OWNER_KEY',
     addressMatch:identity.match===true,
    });

    recovery.assertNotDuplicate(gate.get(taskId).ctx,{action:'VAULT_INIT'});
    const vaultSession={
     ownerAddress:row.ctx.ownerAddress,
     deviceId:opts.deviceId||row.ctx.deviceId,
     backupHash:opts.backupHash,
     migrationCommit:opts.migrationCommit,
     walletSession:opts.walletSession,
    };
    const init=await vaultInit.initialize(recovered,vaultSession);
    if(init.initialized!==true){
     throw reject('VAULT_INIT_PENDING',init.kickStatus||'vault initialization pending');
    }
    gate.advance(taskId,'VAULT_INITIALIZED',{
     operation:'INITIALIZE_KEYVAULT',
     via:init.via,
    });

    if(init.readbackVerified===true){
     gate.advance(taskId,'VAULT_READBACK_VERIFIED',{operation:'INITIALIZE_KEYVAULT'});
    }else{
     await vaultInit.assertReadback(vaultSession);
     gate.advance(taskId,'VAULT_READBACK_VERIFIED',{operation:'INITIALIZE_KEYVAULT'});
    }

    const {report,path:auditPath}=audit.write(gate.get(taskId).ctx,{
     via:init.via,
     importMode:row.ctx.importMode,
     addressMatch:true,
    });
    gate.advance(taskId,'AUDIT_COMPLETED',{
     operation:'AUDIT',
     auditPath:auditPath||undefined,
     reportHash:report.reportHash,
    });
    const ready=gate.advance(taskId,'OWNER_KEYVAULT_READY',{operation:'AUDIT'});
    return {view:ready,audit:report,vault:init,identity};
   }finally{
    recovered?.wipe?.();
   }
  }

  throw reject('R538_TRANSITION',`expected EXPORT_CONFIRMATION_REQUIRED, got ${row.ctx.status}`);
 }

 function ingestByMode(importMode,accepted,exportPayload){
  if(importMode===IMPORT_MODE.PRIVATE_KEY){
   return privateKey.ingest(accepted.privateKeyHex);
  }
  if(importMode===IMPORT_MODE.V3_KEYSTORE){
   const password=exportPayload.password||accepted.password;
   return v3.ingest(accepted.keystoreUtf8,password);
  }
  throw reject('IMPORT_MODE','unsupported importMode');
 }

 /**
  * Full auto path after plan confirmed (for tests / Windows scheduler).
  * Skips real Appium when opts.skipNavigation===true (marks nav complete synthetically).
  */
 async function runWindowsPipeline(taskId,exportPayload,opts={}){
  createTask(taskId);
  if(opts.skipNavigation===true){
   gate.advance(taskId,'DEVICE_NAVIGATION',{operation:'MIGRATE_OWNER_KEY',source:'SKIP_NAV'});
   gate.advance(taskId,'EXPORT_CONFIRMATION_REQUIRED',{operation:'MIGRATE_OWNER_KEY',source:'SKIP_NAV'});
  }else{
   await runDeviceNavigation(taskId,opts.navigation||{});
  }
  return completeAfterExport(taskId,exportPayload,opts);
 }

 return {
  confirmPlan,
  createTask,
  runDeviceNavigation,
  awaitHolderExport,
  completeAfterExport,
  runWindowsPipeline,
  pause:recovery.pause,
  resume:recovery.resume,
  hasPlanConfirmation:gate.hasPlanConfirmation,
  view:gate.view,
  gate,
  adapters:{
   privateKey,
   v3,
   ecdh,
   ownerVerify,
   vaultInit,
   nav,
   handoff,
   recovery,
   audit,
  },
  IMPORT_MODE,
  publicView:publicMigrationView,
 };
}
