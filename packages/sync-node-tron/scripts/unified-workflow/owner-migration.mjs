import {randomBytes,randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {recoverAddress} from 'ethers';
import {digest,canonical,onlyKeys,hexAddress} from './policy.mjs';
import {migrationKeyPair} from './migration-transport.mjs';
import {keyCustodyReport,loadAuthorizedMigrationBackup} from './owner-backup-source.mjs';
import {decrypt} from './migration-v3.mjs';
import {defaultAcl} from '../local-wallet-keyfile.mjs';

export const MIGRATION_PURPOSE='SyncNode.V25.OwnerKeyMigration.InitializeOnly';
/** First-time vault init without a full USDT permission workflow (R5.36 #2). */
export const STANDALONE_INITIALIZE_ONLY='STANDALONE_INITIALIZE_ONLY';
const reject=()=>Object.assign(Error('Owner migration rejected; create a fresh separately approved initialization'),{code:'OWNER_MIGRATION_REJECTED'});
const isStandalone=workflowId=>workflowId===null||workflowId===STANDALONE_INITIALIZE_ONLY||workflowId===undefined;
function runWorker(job,timeoutMs){
 return new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,['--max-old-space-size=256',fileURLToPath(new URL('./owner-migration-worker.mjs',import.meta.url))],{windowsHide:true,stdio:['pipe','pipe','pipe'],env:{PATH:process.env.PATH??'',NODE_ENV:'production'}});
  let out='',done=false;const end=(error,result)=>{if(done)return;done=true;clearTimeout(timer);if(error){child.kill();reject(error instanceof Error?error:Error('Migration import failed'));}else resolve(result);};
  const timer=setTimeout(()=>end(Error('Migration import timed out')),timeoutMs);child.on('error',()=>end(Error('Migration import failed')));child.stdin.on('error',()=>end(Error('Migration import failed')));child.stderr.on('data',()=>{});
  child.stdout.on('data',b=>{out+=b;if(out.length>300000)end(Error('Migration import failed'));});
  child.on('close',code=>{try{const r=JSON.parse(out);if(code!==0||r.error)end(Error(typeof r.error==='string'&&r.error?r.error:'Migration import failed'));else end(null,r);}catch{end(Error('Migration import failed'));}});child.stdin.end(JSON.stringify(job));
 });
}
export function verifyMigrationProof(challenge,signature,owner){try{return '41'+recoverAddress('0x'+digest(challenge),signature).slice(2).toLowerCase()===owner;}catch{return false;}}

// Secret session material is process-local; journal contains only public context and fixed event codes.
// Restart invalidates in-flight sessions. File-exclusive existing Vault commit prevents double initialization.
// R5.33-A: V3 + password file come from Windows OWNER_A_DROP (LOCAL_EXTENSION or IOS_TRONLINK intake). Browser never uploads Keystore/password.
export function createOwnerMigration({vault,engine,store,deviceGate,services,origin,expectedOwner=null,persistKeystore=null,backupSource=null,acl=defaultAcl(),repoRoot=null,now=Date.now,ttlMs=120000,workerTimeoutMs=15000}){
 if(!vault.status().explicitMigration||!deviceGate||typeof services?.ownerFingerprint!=='function')throw Error('Explicit migration, bound DeviceApproval gate and Owner authority reader required');
 if(!backupSource||backupSource.type!=='authorized-v3-backup'||typeof backupSource.passwordFile!=='string')throw Error('Explicit migration requires the Windows authorized V3 backup source');
 const targetOwner=expectedOwner===null?null:hexAddress(expectedOwner);
 const pending=new Map();
 const sweep=setInterval(()=>{for(const [id,p]of pending)if(p.session.expiresAt<=now()){pending.delete(id);vault.cancelMigration?.(id);try{store.changeMigration(id,['AWAITING_APPROVAL'],'EXPIRED');}catch{/* already consumed or journal closed */}}},10000);sweep.unref();
 function checked(id,session){
  const row=store.migration(id),p=pending.get(id);
  if(!row||!p||row.sessionId!==session.id||row.ownerAddress!==session.owner||row.ownerFingerprint!==session.ownerFingerprint||row.status!=='AWAITING_APPROVAL'||row.expiresAt<=now()||session.revokedAt||session.expiresAt<=now())throw reject();
  if(!isStandalone(row.workflowId)){
   const view=engine.get(row.workflowId,session);if(view.revokedAt||view.planHash!==row.authorizationPlanHash||view.state!=='AWAITING_OWNER_APPROVAL')throw reject();
  }
  return {row,p};
 }
 return {
  targetOwner,
  keystoreDrop:typeof persistKeystore==='function',
  close(){clearInterval(sweep);for(const id of pending.keys())vault.cancelMigration?.(id);pending.clear();},
  async issue(workflowId,input,session){
   if(targetOwner!==null&&session.owner!==targetOwner)throw reject();
   onlyKeys(input,['backupHash']);if(!/^[0-9a-f]{64}$/.test(input.backupHash??''))throw reject();
   if(vault.status().configured)throw reject();
   const report=keyCustodyReport(backupSource,{acl,repoRoot});
   if(!report.supported||report.sha256!==input.backupHash)throw reject();
   // Declared address is only a preview; Worker requires deriveAddress(P) == plan Owner. Reject obvious mismatches before approval.
   if(report.addressDeclared!==null&&report.addressDeclared!==session.owner)throw reject();
   // Prove V3 password unlocks before hanging a DeviceApproval plan on the phone.
   let material=null,unlocked=null;
   try{
    material=loadAuthorizedMigrationBackup(backupSource,{acl,repoRoot,sha256:input.backupHash,expectedCredentialVersion:report.passwordFileVersion,expectedBackupIdentity:report.fileIdentity,now});
    unlocked=decrypt(material.keystore,material.password);
    if(unlocked.address!==session.owner)throw reject();
   }catch(e){
    if(e?.code==='OWNER_MIGRATION_REJECTED')throw e;
    throw Object.assign(Error('Owner migration rejected; V3 password does not unlock the deposited Keystore'),{code:'BACKUP_PASSWORD_REJECTED'});
   }finally{
    unlocked?.key?.fill?.(0);
    if(material){if(typeof material.password==='string')material.password='';if(typeof material.keystore==='string')material.keystore='';}
   }
   for(const [id,p]of pending)if(p.session.expiresAt<=now())pending.delete(id);
   if(pending.size>=16)throw reject();
   const standalone=isStandalone(workflowId);
   let authorizationPlan,authorizationPlanHash,expiresAt,storedWorkflowId;
   if(standalone){
    // Independent InitializeOnly: no USDT permission prepare / awaitingOwner workflow.
    authorizationPlan={purpose:MIGRATION_PURPOSE,scope:'INITIALIZE_ONLY_NO_TRANSACTION',ownerAddress:session.owner,standalone:true};
    authorizationPlanHash=digest(authorizationPlan);
    expiresAt=Math.min(now()+ttlMs,session.expiresAt);
    storedWorkflowId=STANDALONE_INITIALIZE_ONLY;
   }else{
    const view=engine.get(workflowId,session);if(view.revokedAt||view.state!=='AWAITING_OWNER_APPROVAL'||view.initializationApproved||view.plan.expiresAt<=now())throw reject();
    authorizationPlan=view.plan;authorizationPlanHash=view.planHash;
    expiresAt=Math.min(now()+ttlMs,session.expiresAt,view.plan.expiresAt);
    storedWorkflowId=workflowId;
   }
   const pair=migrationKeyPair(),id=randomUUID();
   const s={id,purpose:MIGRATION_PURPOSE,origin,ownerAddress:session.owner,authorizationPlanHash,backupHash:input.backupHash,backupFileIdentity:report.fileIdentity,credentialVersion:report.passwordFileVersion,credentialSource:'WINDOWS_PASSWORD_FILE',addressDeclared:report.addressDeclared,nonce:randomBytes(32).toString('base64url'),expiresAt,serverPublicKey:pair.publicKey,recipientFingerprint:digest(pair.publicKey),scope:'INITIALIZE_ONLY_NO_TRANSACTION',consentVersion:1,keySource:'AUTHORIZED_LOCAL_V3'};
   const plan={id,walletAddress:session.owner,expiresAt,purpose:MIGRATION_PURPOSE,migration:s,authorizationPlan};
   const row={...s,sessionId:session.id,workflowId:storedWorkflowId,ownerFingerprint:session.ownerFingerprint,plan,planHash:digest(plan),status:'AWAITING_APPROVAL',events:[{event:'MIGRATION_CREATED',at:now()}]};
   store.createMigration(row);pending.set(id,{session:s,privateKey:pair.privateKey});
   // R5.35: no Passkey registration options — DeviceApproval + V3 password seal only.
   return {migration:s,plan,planHash:row.planHash,authMode:'PASSWORD_V1',passkeyRequired:false,standalone};
  },
  /** @deprecated R5.35 — Passkey registration removed from InitializeOnly. */
  async register(){throw Object.assign(Error('R5.35 InitializeOnly does not use Passkey registration'),{code:'PASSKEY_DEPRECATED',status:404});},
  get(id,session){const r=store.migration(id);if(!r||r.sessionId!==session.id)throw reject();return {id:r.id,status:r.status,ownerAddress:r.ownerAddress,nonce:r.nonce,planHash:r.planHash,expiresAt:r.expiresAt,...(r.result?{result:r.result}:{}),events:r.events};},
  cancel(id,session){const {row}=checked(id,session);pending.delete(id);vault.cancelMigration?.(id);return store.changeMigration(id,['AWAITING_APPROVAL'],'CANCELLED',{events:[...row.events,{event:'MIGRATION_CANCELLED',at:now()}]});},
  async commit(id,{consent,deviceApproval,response},session){
   const {row,p}=checked(id,session);if(targetOwner!==null&&row.ownerAddress!==targetOwner)throw reject();pending.delete(id);store.changeMigration(id,['AWAITING_APPROVAL'],'IMPORTING');
   let material=null;
   try{
    // R5.35 rejects Passkey-only commit bodies.
    if(response!==undefined)throw reject();
    if(canonical(consent)!==canonical({migrationId:id,intentHash:digest(p.session),consentToServerCustody:true,scope:'INITIALIZE_ONLY_NO_TRANSACTION'}))throw reject();
    if(!deviceApproval||deviceApproval.workflowId!==id||deviceApproval.nonce!==p.session.nonce||deviceApproval.expiresAt!==row.expiresAt)throw reject();
    const beforeUnlock=async()=>{
     if(row.expiresAt<=now()||session.expiresAt<=now()||session.revokedAt)throw reject();
     if(await services.ownerFingerprint(row.ownerAddress)!==row.ownerFingerprint)throw reject();
     if(!isStandalone(row.workflowId)){
      const v=engine.get(row.workflowId,session);if(v.revokedAt||v.planHash!==row.authorizationPlanHash||v.state!=='AWAITING_OWNER_APPROVAL')throw reject();
     }
     await deviceGate.verify(row.plan,deviceApproval);
    };
    await beforeUnlock();store.consumeDeviceNonce(deviceApproval.deviceId,deviceApproval.nonce,id);
    // Authorization passed: only now read the configured Windows files. Worker never receives host paths.
    material=loadAuthorizedMigrationBackup(backupSource,{acl,repoRoot,sha256:row.backupHash,expectedCredentialVersion:row.credentialVersion,expectedBackupIdentity:row.backupFileIdentity,now});
    const challenge={purpose:MIGRATION_PURPOSE,origin,migrationId:id,ownerAddress:row.ownerAddress,planHash:row.authorizationPlanHash,nonce:row.nonce,expiresAt:row.expiresAt};
    const expected=targetOwner??row.ownerAddress;
    const result=await vault.initializeMigrationWithPassword(material.password,row,challenge,beforeUnlock,async capability=>{
     const r=await runWorker({...capability,session:p.session,expectedOwner:expected,localBackup:{keystore:material.keystore,password:material.password},challenge},workerTimeoutMs);
     if(r.derivedOwner!==expected||(r.addressDeclared!==null&&r.addressDeclared!==undefined&&r.addressDeclared!==expected))throw reject();
     if(!verifyMigrationProof(challenge,r.signature,row.ownerAddress)||typeof r.keystore!=='string')throw reject();
     if(persistKeystore)persistKeystore(r.keystore,row.backupHash);
     return r.envelope;
    });
    const evidence={...result,migrationId:id,authorizationPlanHash:row.authorizationPlanHash,intentHash:digest(p.session),deviceApprovalHash:digest(deviceApproval),backupHash:row.backupHash,backupAudit:material.audit,derivedOwner:expected,addressDeclared:row.addressDeclared??material.audit.addressDeclared,transactionSigned:false};
    store.changeMigration(id,['IMPORTING'],'COMPLETE',{result:evidence,events:[...row.events,...['MIGRATION_AUTHORIZED','LOCAL_BACKUP_LOADED','ADDRESS_VERIFIED','CHALLENGE_VERIFIED','VAULT_READBACK_VERIFIED','INITIALIZATION_COMPLETE'].map(event=>({event,at:now()}))]});return evidence;
   }catch(error){
    store.changeMigration(id,['IMPORTING'],'FAILED',{events:[...row.events,{event:'MIGRATION_REJECTED',at:now()}]});
    // Surface the underlying cause for R5.36 ops; keep stable public code.
    throw Object.assign(Error(error?.code==='OWNER_MIGRATION_REJECTED'?error.message:('Owner migration rejected; create a fresh separately approved initialization'+(error?.message?` (${error.message})`:''))),{code:'OWNER_MIGRATION_REJECTED',cause:error});
   }
   finally{if(material){if(typeof material.password==='string')material.password='';if(typeof material.keystore==='string')material.keystore='';}vault.cancelMigration?.(id);}
  },
 };
}
