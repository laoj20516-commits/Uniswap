import {randomUUID} from 'node:crypto';
import {digest} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';

/**
 * R5.36 #2: after phone ECDH Deposit lands, Windows V2.5 automatically
 * issues InitializeOnly + DeviceApproval request, then commits once the
 * paired phone approves. TronLink click on Windows is not required for this path.
 * DeviceApproval is still mandatory.
 */
export function createPostDepositInitializeOnly({
  migration,
  approvalRelay,
  services,
  ownerVault,
  now=Date.now,
  pollMs=2000,
  log=console.log,
}){
 if(!migration||!approvalRelay||!services||!ownerVault)throw Error('post-deposit InitializeOnly requires migration, relay, services, vault');
 let active=null,timer=null,closed=false,kickTail=Promise.resolve();

 function clearWatch(){
  if(timer){clearInterval(timer);timer=null;}
 }

 function expired(job){
  const exp=job?.migrationSession?.expiresAt;
  return typeof exp==='number'&&exp<=now();
 }

 async function commitWhenApproved(job){
  if(expired(job)){
   job.status='EXPIRED';
   clearWatch();
   log(`post-deposit InitializeOnly expired migration=${job.migrationId.slice(0,8)}… will re-issue on next kick`);
   return false;
  }
  const row=await approvalRelay.read(job.deviceRequestId);
  if(row?.status!=='approved'||!row.approval)return false;
  const consent={
   migrationId:job.migrationId,
   intentHash:digest(job.migrationSession),
   consentToServerCustody:true,
   scope:'INITIALIZE_ONLY_NO_TRANSACTION',
  };
  await migration.commit(job.migrationId,{consent,deviceApproval:row.approval},job.walletSession);
  job.status='COMMITTED';
  job.committedAt=now();
  clearWatch();
  log(`post-deposit InitializeOnly committed migration=${job.migrationId.slice(0,8)}… vaultConfigured=${ownerVault.status().configured===true}`);
  return true;
 }

 function watch(job){
  clearWatch();
  timer=setInterval(()=>{
   if(closed||!active||active.migrationId!==job.migrationId)return;
   void (async()=>{
    try{
     const done=await commitWhenApproved(job);
     if(done||active?.status!=='EXPIRED')return;
     // Expired pending plan: re-issue so phone polling finds a fresh DeviceApproval.
     const again={deviceId:job.deviceId,backupHash:job.backupHash,ownerAddress:job.ownerAddress};
     active=null;
     await api.kick(again);
    }catch(e){
     const msg=e.message||String(e);
     // Relay bounce / brief HTTPS blip must not freeze AWAITING_PHONE into COMMIT_FAILED.
     if(/unavailable|ECONNREFUSED|fetch failed|socket|ECONNRESET|timed out|network/i.test(msg)){
      log('post-deposit InitializeOnly transient poll: '+msg);
      return;
     }
     if(active?.migrationId===job.migrationId){
      active.status='COMMIT_FAILED';
      active.error=msg;
      clearWatch();
      log('post-deposit InitializeOnly commit failed: '+active.error);
     }
    }
   })();
  },pollMs);
  timer.unref?.();
 }

 async function kickLocked({deviceId,backupHash,ownerAddress}){
  if(closed)return null;
  if(ownerVault.status().configured)return null;
  if(typeof deviceId!=='string'||!/^[0-9a-f]{64}$/.test(deviceId))throw Error('deviceId required');
  if(typeof backupHash!=='string'||!/^[0-9a-f]{64}$/.test(backupHash))throw Error('backupHash required');
  if(typeof ownerAddress!=='string'||!/^41[0-9a-f]{40}$/.test(ownerAddress))throw Error('ownerAddress required');
  // Re-issue when previous pending plan expired or commit permanently failed; otherwise keep the live one.
  if(active?.status==='ISSUING')return active;
  if(active?.status==='AWAITING_PHONE'&&!expired(active))return active;
  // After a transient relay outage wrongly marked COMMIT_FAILED, resume watch if session still live.
  if(active?.status==='COMMIT_FAILED'&&active.deviceRequestId&&!expired(active)){
   active={...active,status:'AWAITING_PHONE'};
   delete active.error;
   watch(active);
   log(`post-deposit InitializeOnly resumed after COMMIT_FAILED migration=${active.migrationId.slice(0,8)}…`);
   return api.getActive();
  }
  if(active?.status==='COMMIT_FAILED'||active?.status==='ISSUE_FAILED'||((active?.status==='AWAITING_PHONE'||active?.status==='EXPIRED')&&expired(active))){
   try{if(active.migrationId&&active.walletSession)migration.cancel(active.migrationId,active.walletSession);}catch{/* ignore */}
   clearWatch();
   active=null;
  }

  const ownerFingerprint=await services.ownerFingerprint(ownerAddress);
  if(typeof ownerFingerprint!=='string'||!/^[0-9a-f]{64}$/.test(ownerFingerprint))throw Error('Owner fingerprint unavailable');
  const walletSession={id:randomUUID(),owner:ownerAddress,ownerFingerprint,expiresAt:now()+1_800_000,revokedAt:null};
  active={status:'ISSUING',deviceId,backupHash,ownerAddress,startedAt:now()};
  try{
   const issued=await migration.issue(null,{backupHash},walletSession);
   let deviceRequestId;
   try{
    const r=await approvalRelay.request({
     deviceId,
     plan:issued.plan,
     planHash:issued.planHash,
     nonce:issued.migration.nonce,
     expiresAt:issued.migration.expiresAt,
    });
    deviceRequestId=r.id;
   }catch(e){
    try{migration.cancel(issued.migration.id,walletSession);}catch{/* ignore */}
    throw e;
   }
   active={
    status:'AWAITING_PHONE',
    deviceId,
    backupHash,
    ownerAddress,
    migrationId:issued.migration.id,
    deviceRequestId,
    planHash:issued.planHash,
    migrationSession:issued.migration,
    walletSession,
    startedAt:active.startedAt,
    issuedAt:now(),
   };
   log(`post-deposit InitializeOnly issued migration=${active.migrationId.slice(0,8)}… deviceRequest=${deviceRequestId.slice(0,8)}… awaiting DeviceApproval`);
   watch(active);
   return api.getActive();
  }catch(e){
   active={status:'ISSUE_FAILED',deviceId,backupHash,ownerAddress,error:e.message||String(e),startedAt:active.startedAt,failedAt:now()};
   log('post-deposit InitializeOnly issue failed: '+active.error);
   return api.getActive();
  }
 }

 const api={
  getActive(){return active?{...active,migrationSession:undefined,walletSession:undefined}:null;},
  close(){closed=true;clearWatch();active=null;},
  // Serialize kicks — parallel Deposit/bootstrap races were issuing two InitializeOnly plans.
  kick(input){
   const run=()=>kickLocked(input);
   const p=kickTail.then(run,run);
   kickTail=p.catch(()=>{});
   return p;
  },
 };
 return api;
}
