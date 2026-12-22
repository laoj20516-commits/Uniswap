import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash,createPrivateKey,generateKeyPairSync,randomBytes,sign} from 'node:crypto';
import {fakeAcl} from './helpers/fake-acl.mjs';
import {A,B,KEY_A} from './helpers/unified-workflow-harness.mjs';
import {ethers} from '../scripts/unified-workflow/tron-adapters.mjs';
import {canonical} from '../scripts/unified-workflow/policy.mjs';
import {createOwnerBackupDeposit} from '../scripts/unified-workflow/owner-backup-deposit.mjs';
import {encryptDepositPayload,encryptPrivateKeyDepositPayload} from '../scripts/unified-workflow/migration-transport.mjs';
import {createWindowsDpapi,DPAPI_PASSWORD_PREFIX} from '../scripts/unified-workflow/windows-dpapi.mjs';
import {authorizedBackupSource,keyCustodyReport,loadAuthorizedMigrationBackup} from '../scripts/unified-workflow/owner-backup-source.mjs';

function deviceKey(){
 const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
 const spki=publicKey.export({format:'der',type:'spki'});
 const deviceId=createHash('sha256').update(spki).digest('hex');
 return {deviceId,publicKeyB64:spki.toString('base64'),privateKey};
}
function signedBody(privateKey,deviceId,fields){
 const payload=Buffer.from(canonical({deviceId,...fields}),'utf8');
 return {deviceId,payload:payload.toString('base64'),signature:sign('sha256',payload,privateKey).toString('base64')};
}

test('official private-key deposit verifies owner and retains only encrypted recoverable backup',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'private-deposit-'));
 const device=deviceKey();
 const backupFile=path.join(dir,'backup.json'),passwordFile=path.join(dir,'password');
 const acl=fakeAcl();
 const store=new Map();
 const dpapi=createWindowsDpapi({
  protect:plain=>{const id=randomBytes(8).toString('hex');store.set(id,Buffer.from(plain));return Buffer.from(id).toString('base64');},
  unprotect:b64=>{const id=Buffer.from(b64,'base64').toString('utf8');return Buffer.from(store.get(id));},
 });
 const now=Date.now();
 const deposit=createOwnerBackupDeposit({backupFile,passwordFile,deviceRegistry:{publicKeyOf:()=>device.publicKeyB64},deviceOwners:{[device.deviceId]:[A]},acl,dpapi,now:()=>now});
 const request=fields=>signedBody(device.privateKey,device.deviceId,{timestamp:now,nonce:randomBytes(16).toString('hex'),...fields});
 try{
  const autoPassword=randomBytes(32).toString('base64url');
  const commit=(key,password)=>{
   const {session}=deposit.session(request({action:'/api/owner-backup/deposit/session'}));
   return deposit.commit(request({action:'/api/owner-backup/deposit/commit',depositId:session.id,importMode:'PRIVATE_KEY',backupHash:createHash('sha256').update(Buffer.from(key,'hex')).digest('hex'),upload:encryptPrivateKeyDepositPayload(session.serverPublicKey,session,{privateKeyHex:key,backupPassword:password})}));
  };
  // Wrong wallet rejected; no dual files written.
  assert.throws(()=>commit('34'.repeat(32),autoPassword),{code:'BACKUP_ADDRESS_MISMATCH'});
  assert.equal(fs.existsSync(backupFile),false);
  {
   const {session}=deposit.session(request({action:'/api/owner-backup/deposit/session'}));
   assert.throws(
    ()=>encryptPrivateKeyDepositPayload(session.serverPublicKey,session,{privateKeyHex:KEY_A}),
    {message:'MIGRATION_ENVELOPE'},
   );
  }
  const out=commit(KEY_A,autoPassword);
  assert.equal(out.deposited,true);
  const encrypted=fs.readFileSync(backupFile,'utf8');
  assert.equal(encrypted.includes(KEY_A),false);
  assert.equal(JSON.stringify(out).includes(KEY_A),false);
  assert.equal(JSON.stringify(out).includes(autoPassword),false);
  // Encrypted backup recovery with auto password (same machine DPAPI unwrap).
  assert.match(fs.readFileSync(passwordFile,'utf8'),new RegExp('^'+DPAPI_PASSWORD_PREFIX));
  const source=authorizedBackupSource({file:backupFile,passwordFile});
  const report=keyCustodyReport(source,{acl,repoRoot:null});
  const material=loadAuthorizedMigrationBackup(source,{
   acl,repoRoot:null,sha256:out.backupHash,
   expectedBackupIdentity:report.fileIdentity,expectedCredentialVersion:report.passwordFileVersion,dpapi,
  });
  assert.equal(material.password,autoPassword);
  assert.equal(material.audit.passwordSource,'DPAPI');
  const restored=ethers.Wallet.fromEncryptedJsonSync(encrypted,material.password);
  assert.equal(restored.privateKey.slice(2).toLowerCase()===KEY_A.toLowerCase(),true);
 }finally{deposit.close();fs.rmSync(dir,{recursive:true,force:true});}
});

test('deposit writes ACL V3 and DPAPI password files; wrong device/owner/replay fail closed',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'owner-backup-deposit-'));const acl=fakeAcl();
 const backupFile=path.join(dir,'authorized-backup.json'),passwordFile=path.join(dir,'authorized-backup.password');
 const store=new Map();
 const dpapi=createWindowsDpapi({protect:plain=>{const id=randomBytes(8).toString('hex');store.set(id,Buffer.from(plain));return Buffer.from(id).toString('base64');},unprotect:b64=>{const id=Buffer.from(b64,'base64').toString('utf8');return Buffer.from(store.get(id));}});
 const device=deviceKey();const other=deviceKey();
 const registry={publicKeyOf:id=>id===device.deviceId?device.publicKeyB64:id===other.deviceId?other.publicKeyB64:null};
 const password=randomBytes(16).toString('hex');
 const keystore=ethers.encryptKeystoreJsonSync(new ethers.Wallet('0x'+KEY_A),password,{scrypt:{N:1024,r:8,p:1}});
 const backupHash=createHash('sha256').update(keystore).digest('hex');
 let clock=1_700_000_000_000;
 const deposit=createOwnerBackupDeposit({
  backupFile,passwordFile,expectedOwner:A,deviceRegistry:registry,deviceOwners:{[device.deviceId]:[A],[other.deviceId]:[B]},
  acl,repoRoot:null,dpapi,now:()=>clock,vaultConfigured:()=>false,
 });
 try{
  const sessionBody=signedBody(device.privateKey,device.deviceId,{action:'/api/owner-backup/deposit/session',timestamp:clock,nonce:randomBytes(12).toString('hex')});
  const {session}=deposit.session(sessionBody);
  assert.equal(session.ownerAddress,A);
  const upload=encryptDepositPayload(session.serverPublicKey,session,{keystore,password});
  const commitBody=signedBody(device.privateKey,device.deviceId,{action:'/api/owner-backup/deposit/commit',timestamp:clock,nonce:randomBytes(12).toString('hex'),depositId:session.id,backupHash,upload});
  const out=deposit.commit(commitBody);
  assert.equal(out.deposited,true);assert.equal(out.backupHash,backupHash);
  assert.equal(out.intakeSource,'IOS_TRONLINK');
  assert.equal(fs.readFileSync(backupFile,'utf8'),keystore);
  assert.match(fs.readFileSync(passwordFile,'utf8'),new RegExp('^'+DPAPI_PASSWORD_PREFIX));
  const source=authorizedBackupSource({file:backupFile,passwordFile});
  const report=keyCustodyReport(source,{acl,repoRoot:null});
  assert.equal(report.supported,true);
  assert.equal(report.intakeSource,'IOS_TRONLINK');
  const material=loadAuthorizedMigrationBackup(source,{acl,repoRoot:null,sha256:backupHash,expectedBackupIdentity:report.fileIdentity,expectedCredentialVersion:report.passwordFileVersion,dpapi});
  assert.equal(material.password,password);assert.equal(material.audit.passwordSource,'DPAPI');
  assert.equal(material.audit.intakeSource,'IOS_TRONLINK');

  assert.throws(()=>deposit.session(signedBody(other.privateKey,other.deviceId,{action:'/api/owner-backup/deposit/session',timestamp:clock,nonce:randomBytes(12).toString('hex')})),e=>e.code==='DEVICE');
  const s2=deposit.session(signedBody(device.privateKey,device.deviceId,{action:'/api/owner-backup/deposit/session',timestamp:clock,nonce:randomBytes(12).toString('hex')}));
  assert.throws(()=>deposit.commit(signedBody(device.privateKey,device.deviceId,{action:'/api/owner-backup/deposit/commit',timestamp:clock,nonce:randomBytes(12).toString('hex'),depositId:s2.session.id,backupHash:'0'.repeat(64),upload:encryptDepositPayload(s2.session.serverPublicKey,s2.session,{keystore,password})})),e=>e.code==='DEPOSIT');
 }finally{deposit.close();fs.rmSync(dir,{recursive:true,force:true});}
});

test('deposit resolves Owner from device binding when migrationOwner pin is absent',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'owner-backup-deposit-dyn-'));const acl=fakeAcl();
 const backupFile=path.join(dir,'authorized-backup.json'),passwordFile=path.join(dir,'authorized-backup.password');
 const device=deviceKey();
 const registry={publicKeyOf:id=>id===device.deviceId?device.publicKeyB64:null};
 let clock=1_700_000_000_000;
 const deposit=createOwnerBackupDeposit({
  backupFile,passwordFile,expectedOwner:null,deviceRegistry:registry,deviceOwners:{[device.deviceId]:[B]},
  acl,repoRoot:null,now:()=>clock,vaultConfigured:()=>false,
 });
 try{
  const target=deposit.target(signedBody(device.privateKey,device.deviceId,{action:'/api/owner-backup/target',timestamp:clock,nonce:randomBytes(12).toString('hex')}));
  assert.equal(target.ownerHex41,B);
  assert.equal(target.ownerPinned,false);
  assert.equal(target.mode,'DYNAMIC_DEVICE_BINDING');
  const {session}=deposit.session(signedBody(device.privateKey,device.deviceId,{action:'/api/owner-backup/deposit/session',timestamp:clock,nonce:randomBytes(12).toString('hex')}));
  assert.equal(session.ownerAddress,B);
  assert.throws(()=>createOwnerBackupDeposit({
   backupFile,passwordFile,expectedOwner:null,deviceRegistry:registry,deviceOwners:{[device.deviceId]:[A,B]},
   acl,repoRoot:null,now:()=>clock,vaultConfigured:()=>false,
  }).target(signedBody(device.privateKey,device.deviceId,{action:'/api/owner-backup/target',timestamp:clock,nonce:randomBytes(12).toString('hex')})),e=>e.code==='DEVICE');
 }finally{deposit.close();fs.rmSync(dir,{recursive:true,force:true});}
});
