import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {harness,A,KEY_A} from './helpers/unified-workflow-harness.mjs';
import {pairedDevice} from './helpers/paired-device.mjs';
import {fakeAcl} from './helpers/fake-acl.mjs';
import {createDeviceApprovalGate,createV24DeviceRegistry} from '../scripts/unified-workflow/device-approval.mjs';
import {createOwnerKeyVault,OWNER_KEY_VAULT_FILE,AUTH_MODE_PASSWORD_V1} from '../scripts/unified-workflow/owner-key-vault.mjs';
import {createOwnerMigration} from '../scripts/unified-workflow/owner-migration.mjs';
import {authorizedBackupSource} from '../scripts/unified-workflow/owner-backup-source.mjs';
import {createUnifiedAuthorization,APPROVED_ACTIONS} from '../scripts/unified-workflow/unified-authorization.mjs';
import {digest} from '../scripts/unified-workflow/policy.mjs';
import {ethers} from '../scripts/unified-workflow/tron-adapters.mjs';

globalThis.window={isSecureContext:true};globalThis.location={origin:'https://localhost:8785'};
function writeAuthorizedBackup(acl,dir,{key=KEY_A,password}={}){
 const file=path.join(dir,'authorized-backup.json'),passwordFile=path.join(dir,'authorized-backup.password');
 const backup=ethers.encryptKeystoreJsonSync(new ethers.Wallet('0x'+key),password,{scrypt:{N:16384,r:8,p:1}});
 fs.writeFileSync(file,backup);fs.writeFileSync(passwordFile,password+'\n');acl.restrict(file);acl.restrict(passwordFile);
 return {backup,backupHash:createHash('sha256').update(backup).digest('hex'),source:authorizedBackupSource({file,passwordFile}),file,passwordFile};
}
export async function setupMigration(t,options={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'owner-migration-explicit-')),device=pairedDevice(dir),acl=fakeAcl();let h;
 const deviceGate=createDeviceApprovalGate({registry:createV24DeviceRegistry({stateFile:device.stateFile}),deviceOwners:{[device.deviceId]:[A]},requireBinding:true,now:()=>h.clock.now});
 const password=options.password??randomBytes(20).toString('hex');
 const authorized=writeAuthorizedBackup(acl,dir,{password});
 let vault;
 h=harness({deviceGate,allowBroadcast:options.allowBroadcast??true,keyCustody:()=>vault&&vault.status().configured===false?vault.acquisitionStatus():null});
 t.after(()=>{h.store.close();fs.rmSync(dir,{recursive:true,force:true});});
 const serverKey=randomBytes(32),vaultDir=path.join(dir,'vault'),origin='https://localhost:8785';
 const openVault=()=>createOwnerKeyVault({explicitMigration:true,dir:vaultDir,serverKey,rpId:'localhost',origin,now:()=>h.clock.now,counterStore:h.store.counterStore,acl,repoRoot:null,keySource:authorized.source,...(options.unlock?{unlock:options.unlock}:{})});
 vault=openVault();const view=await h.engine.prepareActivation(h.request,h.session);
 const migration=createOwnerMigration({vault,engine:h.engine,services:h.services,store:h.store,deviceGate,origin,now:()=>h.clock.now,backupSource:authorized.source,acl,repoRoot:null,...(options.workerTimeoutMs?{workerTimeoutMs:options.workerTimeoutMs}:{})});
 t.after(()=>migration.close());
 const o=await migration.issue(view.id,{backupHash:authorized.backupHash},h.session);
 assert.equal(o.authMode,'PASSWORD_V1');assert.equal(o.passkeyRequired,false);assert.equal(o.options,undefined);
 const approve=()=>device.approve({plan:o.plan,planHash:o.planHash},{workflowId:o.migration.id,nonce:o.migration.nonce,expiresAt:o.migration.expiresAt});
 const input=()=>({consent:{migrationId:o.migration.id,intentHash:digest(o.migration),consentToServerCustody:true,scope:'INITIALIZE_ONLY_NO_TRANSACTION'},deviceApproval:approve()});
 return {h,dir,device,vault,openVault,vaultDir,migration,view,o,password,authorized,input,deviceGate,acl,serverKey};
}
test('explicit local V3 migration initializes PASSWORD_V1 Vault, then unlockToken dual authorization signs and broadcasts',async t=>{
 const s=await setupMigration(t),id=s.o.migration.id;
 assert.equal(s.o.migration.credentialSource,'WINDOWS_PASSWORD_FILE');assert.ok(s.o.migration.credentialVersion);
 const unifiedEmpty=createUnifiedAuthorization({store:s.h.store,engine:s.h.engine,services:s.h.services,vault:s.vault,deviceGate:s.deviceGate,origin:location.origin,now:()=>s.h.clock.now});
 await assert.rejects(unifiedEmpty.options(s.view.id,s.h.session),/separately/);
 await assert.rejects(s.migration.register(id,{},s.h.session),/PASSKEY_DEPRECATED|does not use Passkey/);
 const commitInput=s.input(),result=await s.migration.commit(id,commitInput,s.h.session);
 assert.equal(result.initialized,true);assert.equal(result.readbackVerified,true);assert.equal(result.transactionSigned,false);assert.equal(s.h.sent.length,0);
 assert.equal(result.authMode,AUTH_MODE_PASSWORD_V1);
 assert.equal(result.derivedOwner,A);assert.equal(result.addressDeclared,A);
 assert.equal(result.backupAudit.keystoreSha256,s.authorized.backupHash);assert.ok(result.backupAudit.passwordFileVersion);assert.ok(result.backupAudit.fileIdentity);
 assert.ok(!JSON.stringify(result).includes(s.password));
 assert.equal(s.o.migration.backupFileIdentity,result.backupAudit.fileIdentity);
 const raw=fs.readFileSync(path.join(s.vaultDir,OWNER_KEY_VAULT_FILE),'utf8');assert.ok(!raw.includes(KEY_A)&&!raw.includes(s.password));
 const record=JSON.parse(raw);assert.equal(record.migration.status,'COMPLETE');assert.equal(record.authMode,AUTH_MODE_PASSWORD_V1);assert.ok(record.passwordKdf?.salt);
 assert.equal(s.migration.get(id,s.h.session).status,'COMPLETE');
 await assert.rejects(s.migration.commit(id,commitInput,s.h.session));
 const reopened=s.openVault();assert.equal(reopened.status().configured,true);assert.equal(reopened.status().authMode,AUTH_MODE_PASSWORD_V1);assert.equal(reopened.status().passkeyRequired,false);
 const unlocked=await reopened.unlockPassword(s.password);
 assert.ok(unlocked.unlockToken);assert.ok(unlocked.expiresAt>s.h.clock.now);
 const unified=createUnifiedAuthorization({store:s.h.store,engine:s.h.engine,services:s.h.services,vault:reopened,deviceGate:s.deviceGate,origin:location.origin,now:()=>s.h.clock.now});
 const o=await unified.options(s.view.id,s.h.session);
 assert.equal(o.unlockRequired,true);assert.equal(o.passkeyRequired,false);
 const staleApproval=s.device.approve(s.view,{workflowId:s.view.id,nonce:o.context.nonce,expiresAt:o.context.expiresAt});
 // Rejections before VERIFYING leave context AWAITING_APPROVAL
 await assert.rejects(unified.authorize(o.context.id,{response:{id:'fake'},deviceApproval:staleApproval,approvedActions:[...APPROVED_ACTIONS],planHash:s.view.planHash},s.h.session),/Passkey|PASSKEY/);
 await assert.rejects(unified.authorize(o.context.id,{deviceApproval:staleApproval,approvedActions:[...APPROVED_ACTIONS],planHash:s.view.planHash},s.h.session),/unlockToken/);
 await assert.rejects(unified.authorize(o.context.id,{unlockToken:unlocked.unlockToken,approvedActions:[...APPROVED_ACTIONS],planHash:s.view.planHash},s.h.session),/device|channel|nonce|Both/i);
 const approval=s.device.approve(s.view,{workflowId:s.view.id,nonce:o.context.nonce,expiresAt:o.context.expiresAt});
 const c=await unified.authorize(o.context.id,{unlockToken:unlocked.unlockToken,deviceApproval:approval,approvedActions:[...APPROVED_ACTIONS],planHash:s.view.planHash},s.h.session);
 assert.equal(c.status,'READY_FOR_BROADCAST');assert.equal(c.signatureEvidence.transactionVerified,true);assert.equal(s.h.sent.length,0);
 const out=await unified.broadcast(c.id,{planHash:s.view.planHash,transactionId:c.signatureEvidence.transactionId,approveBroadcast:true},s.h.session);
 assert.equal(out.context.status,'AUTOMATION_ACTIVE');assert.equal(s.h.sent.length,2);
 assert.ok(!JSON.stringify(s.h.store.migration(id)).includes(s.password));
 reopened.lockPassword(unlocked.unlockToken);
 assert.throws(()=>reopened.requireUnlock(unlocked.unlockToken),/expired|missing|UNLOCK/i);
});
for(const scenario of ['consent','password','tamper','device','expired','owner-changed','worker-timeout','readback','credential-swapped','passkey-body'])test('explicit migration fails closed: '+scenario,async t=>{
 const s=await setupMigration(t,{...(scenario==='worker-timeout'?{workerTimeoutMs:1}:{}),...(scenario==='readback'?{unlock:()=>{throw Error('injected readback failure');}}:{})});const input=s.input();
 if(scenario==='consent')input.consent.consentToServerCustody=false;
 if(scenario==='password')fs.writeFileSync(s.authorized.passwordFile,'wrong\n');
 if(scenario==='tamper'){const o=JSON.parse(fs.readFileSync(s.authorized.file,'utf8'));const c=o.crypto||o.Crypto;c.ciphertext=c.ciphertext.slice(0,-1)+(c.ciphertext.endsWith('0')?'1':'0');fs.writeFileSync(s.authorized.file,JSON.stringify(o));}
 if(scenario==='credential-swapped'){fs.writeFileSync(s.authorized.passwordFile,s.password+'-changed\n');s.acl.restrict(s.authorized.passwordFile);}
 if(scenario==='device')input.deviceApproval.nonce='a'.repeat(32);
 if(scenario==='passkey-body')input.response={id:'legacy-passkey'};
 if(scenario==='expired')s.h.clock.now+=120001;
 if(scenario==='owner-changed')s.h.services.ownerFingerprint=async()=> 'f'.repeat(64);
 await assert.rejects(s.migration.commit(s.o.migration.id,input,s.h.session));
 assert.equal(s.vault.status().configured,false);assert.equal(s.h.sent.length,0);assert.equal(fs.existsSync(path.join(s.vaultDir,OWNER_KEY_VAULT_FILE)),false);
 await assert.rejects(s.migration.commit(s.o.migration.id,input,s.h.session));
});
test('issue rejects a backupHash that is not the configured Windows authorized backup',async t=>{
 const s=await setupMigration(t);
 await assert.rejects(s.migration.issue(s.view.id,{backupHash:'0'.repeat(64)},s.h.session));
});
