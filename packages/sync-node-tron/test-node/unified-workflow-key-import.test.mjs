// R5.35: P enters the Owner KeyVault only through the separately approved InitializeOnly migration (PASSWORD_V1);
// R5.2 unified authorization never imports a key. Mapping from the retired Passkey import: work/s06/key-import-mapping.md
import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {randomBytes} from 'node:crypto';
import {harness,A,B,KEY_A,KEY_B} from './helpers/unified-workflow-harness.mjs';
import {fakeAcl} from './helpers/fake-acl.mjs';
import {passwordVaultLab,writeAuthorizedBackup,ORIGIN} from './helpers/password-vault-lab.mjs';
import {createOwnerKeyVault,loadServerVaultKey,keyCustodyReport} from '../scripts/unified-workflow/owner-key-vault.mjs';
import {createUnifiedAuthorization,APPROVED_ACTIONS} from '../scripts/unified-workflow/unified-authorization.mjs';

const N=1024;
const noSecret=e=>![KEY_A,KEY_B].some(k=>String(e?.message).includes(k));
const rejectedFor=cause=>e=>e.code==='OWNER_MIGRATION_REJECTED'&&e.cause?.code===cause&&noSecret(e);
const assertNothingImported=lab=>{
 assert.equal(fs.existsSync(lab.vaultFile),false);assert.equal(lab.vault.status().configured,false);assert.equal(lab.h.sent.length,0);
 if(lab.o)assert.equal(lab.migration.get(lab.o.migration.id,lab.h.session).status,'FAILED');
};
const unifiedFor=(lab,vault)=>createUnifiedAuthorization({store:lab.h.store,engine:lab.h.engine,services:lab.h.services,vault,deviceGate:lab.deviceGate,origin:ORIGIN,now:()=>lab.h.clock.now});

test('should import P once through the separately approved InitializeOnly, sign all three from the vault read back from disk, and keep using it after restart',async t=>{
 const lab=await passwordVaultLab(t,{scryptN:N});
 const bound=lab.view.plan.keyCustody;assert.equal(bound.type,'AUTHORIZED_V3_BACKUP');assert.equal(bound.credentialConfigured,true);assert.equal(bound.kdf,'scrypt');assert.equal(bound.kdfWork,N);
 assert.equal(bound.sha256,lab.vault.acquisitionStatus().sha256);assert.equal(bound.sha256,lab.authorized.backupHash);assert.equal(bound.addressDeclared,A);
 await assert.rejects(()=>unifiedFor(lab,lab.vault).options(lab.view.id,lab.h.session),/separately authorized Owner KeyVault initialization/,'R5.2 never imports');

 const result=await lab.commit();
 assert.deepEqual({initialized:result.initialized,readbackVerified:result.readbackVerified,transactionSigned:result.transactionSigned},{initialized:true,readbackVerified:true,transactionSigned:false});
 assert.doesNotMatch(JSON.stringify(result),/privateKey/i);assert.equal(lab.h.sent.length,0);
 const text=fs.readFileSync(lab.vaultFile,'utf8');
 for(const secret of [KEY_A,KEY_A.toUpperCase(),lab.serverKey.toString('hex'),lab.serverKey.toString('base64url'),lab.password])assert.equal(text.includes(secret),false,'vault file holds a secret');
 assert.deepEqual(lab.acl.inspect(lab.vaultFile).problems,[]);
 const record=JSON.parse(text);assert.equal(record.owner,A);assert.equal(record.envelope.owner.hex41,A);
 await assert.rejects(()=>lab.issue(),e=>e.code==='OWNER_MIGRATION_REJECTED','a configured vault is never initialized twice');

 const restarted=lab.openVault();t.after(()=>restarted.unlockSessions?.close());assert.equal(restarted.status().configured,true);assert.equal(restarted.status().owner,A);
 const {unlockToken}=await restarted.unlockPassword(lab.password);
 const unified=unifiedFor(lab,restarted),o=await unified.options(lab.view.id,lab.h.session);
 assert.equal(o.authMode,'PASSWORD_V1');assert.equal(o.unlockRequired,true);
 const deviceApproval=lab.device.approve(lab.view,{workflowId:lab.view.id,nonce:o.context.nonce,expiresAt:o.context.expiresAt});
 const c=await unified.authorize(o.context.id,{unlockToken,deviceApproval,approvedActions:[...APPROVED_ACTIONS],planHash:lab.view.planHash},lab.h.session);
 assert.equal(c.status,'READY_FOR_BROADCAST');
 assert.deepEqual(c.signatureEvidence,{sessionVerified:true,approvalVerified:true,transactionVerified:true,transactionId:lab.view.plan.prepared.permissionTransaction.txID});
 assert.doesNotMatch(JSON.stringify(c),/privateKey|unlockToken/i);assert.equal(lab.h.sent.length,0);
 const out=await unified.broadcast(c.id,{planHash:lab.view.planHash,transactionId:lab.view.plan.prepared.permissionTransaction.txID,approveBroadcast:true},lab.h.session);
 assert.equal(out.context.status,'AUTOMATION_ACTIVE');assert.equal(lab.h.sent.length,2);
});

test('should need both the server key and the V3 password to decrypt the stored key',async t=>{
 const lab=await passwordVaultLab(t,{scryptN:N});await lab.commit();
 await assert.rejects(()=>lab.openVault(randomBytes(32)).unlockPassword(lab.password),e=>e.code==='DECRYPT_FAILED','another server key with the right password');
 const vault=lab.openVault();t.after(()=>vault.unlockSessions?.close());
 await assert.rejects(()=>vault.unlockPassword('not-the-password'),e=>e.code==='DECRYPT_FAILED','the server key with a wrong password');
 const {unlockToken}=await vault.unlockPassword(lab.password);assert.match(unlockToken,/^[A-Za-z0-9_-]{32,}$/);
 assert.equal(vault.requireUnlock(unlockToken).owner,A);
});

test('should pause before any plan or decryption when the keystore declares another wallet',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'syncnode-target-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const acl=fakeAcl(),{source}=writeAuthorizedBackup(acl,dir,{key:KEY_B,password:'test-credential',scryptN:N});let decrypts=0;
 const vault=createOwnerKeyVault({explicitMigration:true,dir:path.join(dir,'vault'),serverKey:randomBytes(32),rpId:'localhost',origin:ORIGIN,acl,repoRoot:null,keySource:source,decrypt:()=>{decrypts++;return null;}});
 const h=harness({keyCustody:()=>vault.acquisitionStatus()});t.after(()=>h.store.close());
 await assert.rejects(()=>h.engine.prepareActivation(h.request,h.session),e=>e.code==='BACKUP_TARGET_MISMATCH'&&/工作流已暂停/.test(e.message)&&!e.message.includes(KEY_B));
 assert.equal(decrypts,0);assert.equal(h.sent.length,0);assert.equal(vault.status().configured,false);
});

test('should refuse at issue, before any device request, a backup that does not hold the session Owner key',async t=>{
 for(const [label,prepare,code] of [
  ['other key',{key:KEY_B,transform:o=>{delete o.address;}},'OWNER_MIGRATION_REJECTED'],
  ['declared address',{key:KEY_B,transform:o=>{o.address=A.slice(2);}},'BACKUP_PASSWORD_REJECTED'],
 ]){
  await t.test(label,async t2=>{
   const lab=await passwordVaultLab(t2,{...prepare,scryptN:N,issue:false});
   await assert.rejects(()=>lab.issue(),e=>e.code===code&&noSecret(e));
   assertNothingImported(lab);
  });
 }
 await t.test('keystore digest',async t2=>{
  const lab=await passwordVaultLab(t2,{scryptN:N,issue:false});
  await assert.rejects(()=>lab.migration.issue(lab.view.id,{backupHash:'00'.repeat(32)},lab.h.session),e=>e.code==='OWNER_MIGRATION_REJECTED');
  assertNothingImported(lab);
 });
});

test('should import nothing when the consent is missing, carries a key, or carries an extra field',async t=>{
 for(const [label,change] of [
  ['no consent',c=>({...c,consentToServerCustody:false})],
  ['browser supplies the key',c=>({...c,privateKey:KEY_A})],
  ['extra field',c=>({...c,note:'x'})],
  ['wider scope',c=>({...c,scope:'SIGN'})],
 ]){
  await t.test(label,async t2=>{
   const lab=await passwordVaultLab(t2,{scryptN:N});const input=lab.consentInput();
   await assert.rejects(()=>lab.commit({...input,consent:change(input.consent)}),rejectedFor('OWNER_MIGRATION_REJECTED'));
   assertNothingImported(lab);
  });
 }
});

test('should report the missing condition and import nothing when the configured backup or credential disappears',async t=>{
 for(const [label,remove,code] of [['backup',l=>fs.rmSync(l.authorized.file),'BACKUP_MISSING'],['credential',l=>fs.rmSync(l.authorized.passwordFile),'BACKUP_PASSWORD_NOT_CONFIGURED']]){
  await t.test(label,async t2=>{
   const lab=await passwordVaultLab(t2,{scryptN:N});remove(lab);
   await assert.rejects(()=>lab.commit(),e=>rejectedFor(code)(e)&&e.cause.message===lab.vault.acquisitionStatus().detail);
   assertNothingImported(lab);
  });
 }
});

test('should reject a credential or a backup changed after approval',async t=>{
 await t.test('credential replaced',async t2=>{
  const lab=await passwordVaultLab(t2,{scryptN:N});
  fs.writeFileSync(lab.authorized.passwordFile,'not-the-credential\n');lab.acl.restrict(lab.authorized.passwordFile);
  await assert.rejects(()=>lab.commit(),rejectedFor('BACKUP_CHANGED'));
  assertNothingImported(lab);
 });
 await t.test('backup swapped',async t2=>{
  const lab=await passwordVaultLab(t2,{scryptN:N});
  const o=JSON.parse(fs.readFileSync(lab.authorized.file,'utf8'));const c=o.crypto||o.Crypto;c.ciphertext=c.ciphertext.slice(0,-1)+(c.ciphertext.endsWith('0')?'1':'0');fs.writeFileSync(lab.authorized.file,JSON.stringify(o));
  await assert.rejects(()=>lab.commit(),rejectedFor('BACKUP_CHANGED'));
  assertNothingImported(lab);
 });
});

test('should import from a pbkdf2 backup and refuse a KDF or a source outside the supported bounds',async t=>{
 const lab=await passwordVaultLab(t,{kdf:'pbkdf2'});assert.equal(lab.view.plan.keyCustody.kdf,'pbkdf2');assert.equal(lab.view.plan.keyCustody.kdfWork,1000);
 const result=await lab.commit();assert.equal(result.initialized,true);assert.equal(result.readbackVerified,true);
 for(const [label,prepare,code] of [['kdf too small',{transform:o=>{(o.crypto||o.Crypto).kdfparams.n=512;}},'BACKUP_KDF_UNSUPPORTED'],['backup absent',{remove:true},'BACKUP_MISSING']]){
  await t.test(label,async t2=>{
   const dir=fs.mkdtempSync(path.join(os.tmpdir(),'syncnode-pause-'));t2.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
   const acl=fakeAcl(),{source,file}=writeAuthorizedBackup(acl,dir,{password:'test-credential',scryptN:N,transform:prepare.transform});if(prepare.remove)fs.rmSync(file);
   const report=keyCustodyReport(source,{acl,repoRoot:null});assert.equal(report.problem,code);assert.match(report.detail,/工作流已暂停/);
   const h=harness({keyCustody:()=>keyCustodyReport(source,{acl,repoRoot:null})});t2.after(()=>h.store.close());
   await assert.rejects(()=>h.engine.prepareActivation(h.request,h.session),e=>e.code===code&&e.message===report.detail);
   assert.equal(h.sent.length,0);
  });
 }
});

test('should reject a Passkey registration or assertion in place of the password InitializeOnly',async t=>{
 const lab=await passwordVaultLab(t,{scryptN:N});
 await assert.rejects(()=>lab.migration.register(lab.o.migration.id,{},lab.h.session),e=>e.code==='PASSKEY_DEPRECATED');
 await assert.rejects(()=>lab.commit({...lab.consentInput(),response:{id:'legacy-passkey'}}),rejectedFor('OWNER_MIGRATION_REJECTED'));
 assertNothingImported(lab);
});

test('should stop at the device gate, before the backup is read, when the device or the approved plan does not match',async t=>{
 for(const [label,input,cause] of [
  ['unpaired',lab=>{fs.writeFileSync(lab.device.stateFile,JSON.stringify({devices:{}}));return lab.consentInput();},'DEVICE_APPROVAL_REJECTED'],
  ['planHash',lab=>{const i=lab.consentInput();return {...i,deviceApproval:lab.device.approve({plan:lab.o.plan,planHash:'ab'.repeat(32)},{workflowId:lab.o.migration.id,nonce:lab.o.migration.nonce,expiresAt:lab.o.migration.expiresAt})};},'PLAN_HASH_MISMATCH'],
  ['nonce',lab=>{const i=lab.consentInput();return {...i,deviceApproval:{...i.deviceApproval,nonce:'other-nonce'}};},'OWNER_MIGRATION_REJECTED'],
 ]){
  await t.test(label,async t2=>{
   const lab=await passwordVaultLab(t2,{scryptN:N});
   // Removing the backup after issue makes any read attempt surface as BACKUP_MISSING instead of the gate's code.
   const built=input(lab);fs.rmSync(lab.authorized.file);
   await assert.rejects(()=>lab.commit(built),rejectedFor(cause));
   assertNothingImported(lab);
  });
 }
});

test('should delete the new vault and enable no signature when read-back fails',async t=>{
 const lab=await passwordVaultLab(t,{scryptN:N,unlock:()=>{throw Object.assign(Error('read-back failed'),{code:'DECRYPT_FAILED'});}});
 await assert.rejects(()=>lab.commit(),e=>e.code==='OWNER_MIGRATION_REJECTED'&&noSecret(e));
 assertNothingImported(lab);
});

test('should revoke the vault only for A with a fresh password unlock, erasing the ciphertext',async t=>{
 const lab=await passwordVaultLab(t,{scryptN:N});await lab.commit();
 const vault=lab.openVault();t.after(()=>vault.unlockSessions?.close());const vaultId=vault.status().vaultId;
 assert.throws(()=>vault.revokeOptions(B),e=>e.code==='OWNER_VAULT_OWNER_MISMATCH');
 const options=vault.revokeOptions(A);assert.equal(options.authMode,'PASSWORD_V1');assert.equal(options.unlockRequired,true);
 await assert.rejects(()=>vault.revoke(A,randomBytes(32).toString('base64url')),e=>e.code==='UNLOCK_EXPIRED');
 const stale=(await vault.unlockPassword(lab.password)).unlockToken;vault.lockPassword(stale);
 await assert.rejects(()=>vault.revoke(A,stale),e=>e.code==='UNLOCK_EXPIRED');
 assert.equal(fs.existsSync(lab.vaultFile),true);
 const {unlockToken}=await vault.unlockPassword(lab.password);
 const out=await vault.revoke(A,unlockToken);assert.equal(out.revoked,true);assert.equal(out.vaultId,vaultId);
 assert.equal(fs.existsSync(lab.vaultFile),false);assert.equal(vault.status().configured,false);assert.equal(lab.openVault().status().configured,false);
 const tomb=JSON.parse(fs.readFileSync(path.join(lab.vaultDir,`owner-key-vault-revoked-${vaultId}.json`),'utf8'));
 assert.equal(tomb.owner,A);assert.equal('envelope' in tomb,false);
 await assert.rejects(()=>vault.unlockPassword(lab.password),e=>e.code==='KEY_VAULT_EMPTY');
});

test('should keep the server key private, outside the repository and exactly 32 bytes',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'syncnode-server-key-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const acl=fakeAcl(),file=path.join(dir,'secrets','server-vault.key');
 assert.throws(()=>loadServerVaultKey(file,{acl,repoRoot:null}),e=>e.code==='SERVER_KEY_MISSING');
 const key=loadServerVaultKey(file,{acl,repoRoot:null,create:true});assert.equal(key.length,32);
 assert.deepEqual(loadServerVaultKey(file,{acl,repoRoot:null}),key);
 assert.throws(()=>loadServerVaultKey(path.join(dir,'in-repo.key'),{acl,repoRoot:dir,create:true}),e=>e.code==='INSIDE_REPO');
 const loose=path.join(dir,'loose.key');fs.writeFileSync(loose,randomBytes(32).toString('base64url'));
 assert.throws(()=>loadServerVaultKey(loose,{acl,repoRoot:null}),e=>e.code==='SERVER_KEY_ACL');
 const short=path.join(dir,'short.key');fs.writeFileSync(short,randomBytes(16).toString('base64url'));acl.restrict(short);
 assert.throws(()=>loadServerVaultKey(short,{acl,repoRoot:null}),e=>e.code==='SERVER_KEY_INVALID');
 assert.throws(()=>loadServerVaultKey('relative.key',{acl,repoRoot:null}),e=>e.code==='SERVER_KEY_PATH');
});

test('should refuse to start on a vault record bound to another rpId or not private',async t=>{
 const lab=await passwordVaultLab(t,{scryptN:N});await lab.commit();
 const open=extra=>createOwnerKeyVault({explicitMigration:true,dir:lab.vaultDir,serverKey:lab.serverKey,rpId:'localhost',origin:ORIGIN,acl:lab.acl,repoRoot:null,...extra});
 assert.throws(()=>open({rpId:'other.example',origin:'https://other.example'}),e=>e.code==='KEY_VAULT_INVALID');
 assert.throws(()=>open({acl:fakeAcl()}),e=>e.code==='KEY_VAULT_ACL');
 assert.throws(()=>open({rpId:'example.com'}),/does not serve this origin/);
});
