// R5.35 PASSWORD_V1 Owner KeyVault lab: Windows authorized V3 backup → DeviceApproval InitializeOnly → unlockToken.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {createHash,createCipheriv,pbkdf2Sync,randomBytes} from 'node:crypto';
import {harness,A,KEY_A} from './unified-workflow-harness.mjs';
import {pairedDevice} from './paired-device.mjs';
import {fakeAcl} from './fake-acl.mjs';
import {createDeviceApprovalGate,createV24DeviceRegistry} from '../../scripts/unified-workflow/device-approval.mjs';
import {createOwnerKeyVault,OWNER_KEY_VAULT_FILE} from '../../scripts/unified-workflow/owner-key-vault.mjs';
import {createOwnerMigration} from '../../scripts/unified-workflow/owner-migration.mjs';
import {authorizedBackupSource} from '../../scripts/unified-workflow/owner-backup-source.mjs';
import {createUnifiedAuthorization,APPROVED_ACTIONS} from '../../scripts/unified-workflow/unified-authorization.mjs';
import {deriveVaultOwner} from '../../scripts/unified-workflow/owner-vault-signer.mjs';
import {digest} from '../../scripts/unified-workflow/policy.mjs';
import {ethers} from '../../scripts/unified-workflow/tron-adapters.mjs';

export const ORIGIN='https://localhost:8785';
// The migration worker runs the browser deposit code, which requires a secure-context origin.
globalThis.window??={isSecureContext:true};globalThis.location??={origin:ORIGIN};

// pbkdf2 V3 fixture, so the frozen keystore path is exercised on both KDFs it supports. scrypt comes from ethers itself.
function pbkdf2Keystore(privateKey,password){
 const salt=randomBytes(32),iv=randomBytes(16),dk=pbkdf2Sync(Buffer.from(password,'utf8'),salt,1000,32,'sha256');
 const cipher=createCipheriv('aes-128-ctr',dk.subarray(0,16),iv),ct=Buffer.concat([cipher.update(Buffer.from(privateKey,'hex')),cipher.final()]);
 const mac=ethers.keccak256(Buffer.concat([dk.subarray(16,32),ct])).slice(2);dk.fill(0);
 return JSON.stringify({version:3,address:deriveVaultOwner(privateKey).hex41.slice(2),crypto:{cipher:'aes-128-ctr',cipherparams:{iv:iv.toString('hex')},ciphertext:ct.toString('hex'),kdf:'pbkdf2',kdfparams:{c:1000,dklen:32,prf:'hmac-sha256',salt:salt.toString('hex')},mac}});
}
export function writeAuthorizedBackup(acl,dir,{key=KEY_A,password,kdf='scrypt',scryptN=16384,transform=null}={}){
 const file=path.join(dir,'authorized-backup.json'),passwordFile=path.join(dir,'authorized-backup.password');
 let backup=kdf==='pbkdf2'?pbkdf2Keystore(key,password):ethers.encryptKeystoreJsonSync(new ethers.Wallet('0x'+key),password,{scrypt:{N:scryptN,r:8,p:1}});
 if(transform){const o=JSON.parse(backup);transform(o);backup=JSON.stringify(o);}
 fs.writeFileSync(file,backup);fs.writeFileSync(passwordFile,password+'\n');acl.restrict(file);acl.restrict(passwordFile);
 return {backup,backupHash:createHash('sha256').update(backup).digest('hex'),source:authorizedBackupSource({file,passwordFile}),file,passwordFile};
}

/** Prepares a workflow for A and, unless `issue:false`, issues the separately approved InitializeOnly migration. */
export async function passwordVaultLab(t,{key=KEY_A,kdf='scrypt',scryptN,transform=null,file=false,allowBroadcast=true,password=randomBytes(20).toString('hex'),unlock,workerTimeoutMs,issue=true}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'password-vault-lab-')),device=pairedDevice(dir),acl=fakeAcl();let h,vault;
 const deviceGate=createDeviceApprovalGate({registry:createV24DeviceRegistry({stateFile:device.stateFile}),deviceOwners:{[device.deviceId]:[A]},requireBinding:true,now:()=>h.clock.now});
 const authorized=writeAuthorizedBackup(acl,dir,{key,password,kdf,scryptN,transform});
 h=harness({file:file?path.join(dir,'ledger.sqlite'):':memory:',deviceGate,allowBroadcast,keyCustody:()=>vault&&vault.status().configured===false?vault.acquisitionStatus():null});
 t.after(()=>{h.store.close();fs.rmSync(dir,{recursive:true,force:true});});
 const serverKey=randomBytes(32),vaultDir=path.join(dir,'vault'),vaultFile=path.join(vaultDir,OWNER_KEY_VAULT_FILE);
 const openVault=(k=serverKey)=>createOwnerKeyVault({explicitMigration:true,dir:vaultDir,serverKey:k,rpId:'localhost',origin:ORIGIN,now:()=>h.clock.now,counterStore:h.store.counterStore,acl,repoRoot:null,keySource:authorized.source,...(unlock?{unlock}:{})});
 vault=openVault();
 const migration=createOwnerMigration({vault,engine:h.engine,services:h.services,store:h.store,deviceGate,origin:ORIGIN,now:()=>h.clock.now,backupSource:authorized.source,acl,repoRoot:null,...(workerTimeoutMs?{workerTimeoutMs}:{})});
 t.after(()=>{migration.close();vault.unlockSessions?.close();});
 const view=await h.engine.prepareActivation(h.request,h.session);
 const lab={h,dir,device,deviceGate,acl,serverKey,vaultDir,vaultFile,openVault,vault,migration,view,password,authorized,o:null,
  issue:()=>migration.issue(view.id,{backupHash:authorized.backupHash},h.session),
  consentInput(o=lab.o){return {consent:{migrationId:o.migration.id,intentHash:digest(o.migration),consentToServerCustody:true,scope:'INITIALIZE_ONLY_NO_TRANSACTION'},
   deviceApproval:device.approve({plan:o.plan,planHash:o.planHash},{workflowId:o.migration.id,nonce:o.migration.nonce,expiresAt:o.migration.expiresAt})};},
  commit(input=lab.consentInput()){return migration.commit(lab.o.migration.id,input,h.session);},
 };
 if(issue)lab.o=await lab.issue();
 return lab;
}

/**
 * Initializes A's PASSWORD_V1 vault, unlocks it with the V3 password and opens a R5.2 unified authorization.
 * `unlocks` counts the times the vault was allowed past every check to decrypt and sign.
 */
export async function unifiedPasswordLab(t,options={}){
 const lab=await passwordVaultLab(t,options);
 await lab.commit();
 const vault=lab.openVault();t.after(()=>vault.unlockSessions?.close());
 let unlocks=0;
 const counted={...vault,unifiedWithUnlock:(token,c,plan,message,beforeUnlock)=>vault.unifiedWithUnlock(token,c,plan,message,async()=>{await beforeUnlock();unlocks++;})};
 const {unlockToken}=await vault.unlockPassword(lab.password);
 const {h}=lab;
 const service=()=>createUnifiedAuthorization({store:h.store,engine:h.engine,services:h.services,vault:counted,deviceGate:lab.deviceGate,origin:ORIGIN,now:()=>h.clock.now});
 let unified=service();
 const o=await unified.options(lab.view.id,h.session);
 const deviceApproval=lab.device.approve(lab.view,{workflowId:lab.view.id,nonce:o.context.nonce,expiresAt:o.context.expiresAt});
 return {...lab,vault,unlockToken,o,deviceApproval,
  input:()=>({unlockToken,deviceApproval,approvedActions:[...APPROVED_ACTIONS],planHash:lab.view.planHash}),
  get unified(){return unified;},get unlocks(){return unlocks;},
  reopen(){h.reopen();unified=service();},
  broadcast:()=>({planHash:lab.view.planHash,transactionId:lab.view.plan.prepared.permissionTransaction.txID,approveBroadcast:true})};
}
