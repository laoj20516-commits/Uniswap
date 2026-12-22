/**
 * Server integration: PWA-shaped PRIVATE_KEY ECDH deposit → Windows Deposit routes.
 * Wrong Owner rejected; success writes ACL V3 + DPAPI password; plaintext key never in response.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash,randomBytes,sign} from 'node:crypto';
import selfsigned from 'selfsigned';
import {createV25App} from '../server/v25-workflow.mjs';
import {A,KEY_A} from '../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';
import {pairedDevice} from '../../sync-node-tron/test-node/helpers/paired-device.mjs';
import {fakeAcl} from '../../sync-node-tron/test-node/helpers/fake-acl.mjs';
import {createV24DeviceRegistry} from '../../sync-node-tron/scripts/unified-workflow/device-approval.mjs';
import {createOwnerBackupDeposit} from '../../sync-node-tron/scripts/unified-workflow/owner-backup-deposit.mjs';
import {encryptPrivateKeyDepositPayload} from '../../sync-node-tron/scripts/unified-workflow/migration-transport.mjs';
import {
 createWindowsDpapi,
 DPAPI_PASSWORD_PREFIX,
 sealPasswordForDisk,
 unsealPasswordFromDisk,
} from '../../sync-node-tron/scripts/unified-workflow/windows-dpapi.mjs';
import {authorizedBackupSource,keyCustodyReport,loadAuthorizedMigrationBackup} from '../../sync-node-tron/scripts/unified-workflow/owner-backup-source.mjs';
import {canonical} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {ethers} from '../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
import {createR537MigrationService} from '../automation/r537/r537-migration-service.mjs';
import {isolateWorkflowArtifacts} from './helpers/workflow-artifacts.mjs';
isolateWorkflowArtifacts();

function request(origin,route,{method='POST',body}={}){
 return new Promise((resolve,reject)=>{
  const u=new URL(route,origin);
  const payload=JSON.stringify(body);
  const req=https.request({
   hostname:u.hostname,port:u.port,path:u.pathname,method,rejectUnauthorized:false,
   headers:{'content-type':'application/json','content-length':Buffer.byteLength(payload)},
  },res=>{
   let data='';res.on('data',c=>data+=c);res.on('end',()=>{
    let json=null;try{json=JSON.parse(data);}catch{json={raw:data};}
    resolve({status:res.statusCode,json});
   });
  });
  req.on('error',reject);req.write(payload);req.end();
 });
}

function signedBody(privateKey,deviceId,fields){
 const payload=Buffer.from(canonical({deviceId,...fields}),'utf8');
 return {deviceId,payload:payload.toString('base64'),signature:sign('sha256',payload,privateKey).toString('base64')};
}

test('HTTP PRIVATE_KEY deposit: wrong wallet rejected; success writes DPAPI recoverable backup',{timeout:60000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pk-deposit-http-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const cert=selfsigned.generate([{name:'commonName',value:'localhost'}],{keySize:2048,algorithm:'sha256'});
 const server=https.createServer({key:cert.private,cert:cert.cert});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(()=>new Promise(r=>{server.closeAllConnections();server.close(r);}));
 const origin='https://localhost:'+server.address().port;

 const device=pairedDevice(dir);
 const registry=createV24DeviceRegistry({stateFile:device.stateFile});
 const acl=fakeAcl();
 const backupFile=path.join(dir,'authorized-backup.json');
 const passwordFile=path.join(dir,'authorized-backup.password');
 const store=new Map();
 const dpapi=createWindowsDpapi({
  protect:plain=>{const id=randomBytes(8).toString('hex');store.set(id,Buffer.from(plain));return Buffer.from(id).toString('base64');},
  unprotect:b64=>{const id=Buffer.from(b64,'base64').toString('utf8');return Buffer.from(store.get(id));},
 });
 const now=Date.now();
 const backupDeposit=createOwnerBackupDeposit({
  backupFile,passwordFile,expectedOwner:A,
  deviceRegistry:registry,deviceOwners:{[device.deviceId]:[A]},
  acl,repoRoot:null,dpapi,now:()=>now,vaultConfigured:()=>false,
 });
 t.after(()=>backupDeposit.close());
 server.on('request',createV25App({
  engine:{},services:{signerAddress:()=>null},origin,
  backupDeposit,deviceOwners:{[device.deviceId]:[A]},deviceRegistry:registry,
  signerReady:true,deviceApprovalRequired:true,now:()=>now,
 }));

 const req=(fields)=>signedBody(device.privateKey,device.deviceId,{timestamp:now,nonce:randomBytes(12).toString('hex'),...fields});

 const target=await request(origin,'/api/owner-backup/target',{body:req({action:'/api/owner-backup/target'})});
 assert.equal(target.status,200,JSON.stringify(target.json));
 assert.equal(target.json.ownerHex41,A);

 const sessionResp=await request(origin,'/api/owner-backup/deposit/session',{body:req({action:'/api/owner-backup/deposit/session'})});
 assert.equal(sessionResp.status,200,JSON.stringify(sessionResp.json));
 const session=sessionResp.json.session;
 assert.equal(session.ownerAddress,A);

 const wrongKey='34'.repeat(32);
 const wrongPwd=randomBytes(32).toString('base64url');
 const wrong=await request(origin,'/api/owner-backup/deposit/commit',{
  body:req({
   action:'/api/owner-backup/deposit/commit',
   depositId:session.id,
   importMode:'PRIVATE_KEY',
   backupHash:createHash('sha256').update(Buffer.from(wrongKey,'hex')).digest('hex'),
   upload:encryptPrivateKeyDepositPayload(session.serverPublicKey,session,{privateKeyHex:wrongKey,backupPassword:wrongPwd}),
  }),
 });
 assert.equal(wrong.status,400);
 assert.equal(wrong.json.code,'BACKUP_ADDRESS_MISMATCH');
 assert.equal(fs.existsSync(backupFile),false);

 const session2=(await request(origin,'/api/owner-backup/deposit/session',{body:req({action:'/api/owner-backup/deposit/session'})})).json.session;
 const autoPassword=randomBytes(32).toString('base64url');
 const ok=await request(origin,'/api/owner-backup/deposit/commit',{
  body:req({
   action:'/api/owner-backup/deposit/commit',
   depositId:session2.id,
   importMode:'PRIVATE_KEY',
   backupHash:createHash('sha256').update(Buffer.from(KEY_A,'hex')).digest('hex'),
   upload:encryptPrivateKeyDepositPayload(session2.serverPublicKey,session2,{privateKeyHex:KEY_A,backupPassword:autoPassword}),
  }),
 });
 assert.equal(ok.status,200,JSON.stringify(ok.json));
 assert.equal(ok.json.deposited,true);
 assert.equal(ok.json.ownerAddress,A);
 assert.equal(JSON.stringify(ok.json).includes(KEY_A),false);
 assert.equal(JSON.stringify(ok.json).includes(autoPassword),false);

 const encrypted=fs.readFileSync(backupFile,'utf8');
 assert.equal(encrypted.includes(KEY_A),false);
 assert.match(fs.readFileSync(passwordFile,'utf8'),new RegExp('^'+DPAPI_PASSWORD_PREFIX));

 const source=authorizedBackupSource({file:backupFile,passwordFile});
 const report=keyCustodyReport(source,{acl,repoRoot:null});
 const material=loadAuthorizedMigrationBackup(source,{
  acl,repoRoot:null,sha256:ok.json.backupHash,
  expectedBackupIdentity:report.fileIdentity,expectedCredentialVersion:report.passwordFileVersion,dpapi,
 });
 assert.equal(material.password,autoPassword);
 assert.equal(material.audit.passwordSource,'DPAPI');
 const restored=ethers.Wallet.fromEncryptedJsonSync(encrypted,material.password);
 assert.equal(restored.privateKey.slice(2).toLowerCase(),KEY_A.toLowerCase());
});

test('HTTP PRIVATE_KEY deposit with r537TaskId bridges OWNER_VERIFIED and returns linked status',{timeout:60000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pk-deposit-r537-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const cert=selfsigned.generate([{name:'commonName',value:'localhost'}],{keySize:2048,algorithm:'sha256'});
 const server=https.createServer({key:cert.private,cert:cert.cert});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(()=>new Promise(r=>{server.closeAllConnections();server.close(r);}));
 const origin='https://localhost:'+server.address().port;

 const device=pairedDevice(dir);
 const registry=createV24DeviceRegistry({stateFile:device.stateFile});
 const acl=fakeAcl();
 const backupFile=path.join(dir,'authorized-backup.json');
 const passwordFile=path.join(dir,'authorized-backup.password');
 const store=new Map();
 const dpapi=createWindowsDpapi({
  protect:plain=>{const id=randomBytes(8).toString('hex');store.set(id,Buffer.from(plain));return Buffer.from(id).toString('base64');},
  unprotect:b64=>{const id=Buffer.from(b64,'base64').toString('utf8');return Buffer.from(store.get(id));},
 });
 const now=Date.now();
 const backupDeposit=createOwnerBackupDeposit({
  backupFile,passwordFile,expectedOwner:A,
  deviceRegistry:registry,deviceOwners:{[device.deviceId]:[A]},
  acl,repoRoot:null,dpapi,now:()=>now,vaultConfigured:()=>false,
 });
 t.after(()=>backupDeposit.close());
 const r537Migration=createR537MigrationService({});
 const task=r537Migration.create({
  deviceId:device.deviceId,
  ownerBase58:'TOwnerHttp',
  ownerHex41:A,
 });
 assert.equal(task.status,'OWNER_VERIFIED');

 server.on('request',createV25App({
  engine:{},services:{signerAddress:()=>null},origin,
  backupDeposit,r537Migration,
  deviceOwners:{[device.deviceId]:[A]},deviceRegistry:registry,
  signerReady:true,deviceApprovalRequired:true,now:()=>now,
 }));

 const req=(fields)=>signedBody(device.privateKey,device.deviceId,{timestamp:now,nonce:randomBytes(12).toString('hex'),...fields});
 const {session}=(await request(origin,'/api/owner-backup/deposit/session',{body:req({action:'/api/owner-backup/deposit/session'})})).json;
 const autoPassword=randomBytes(32).toString('base64url');
 const ok=await request(origin,'/api/owner-backup/deposit/commit',{
  body:{
   ...req({
    action:'/api/owner-backup/deposit/commit',
    depositId:session.id,
    importMode:'PRIVATE_KEY',
    backupHash:createHash('sha256').update(Buffer.from(KEY_A,'hex')).digest('hex'),
    upload:encryptPrivateKeyDepositPayload(session.serverPublicKey,session,{privateKeyHex:KEY_A,backupPassword:autoPassword}),
   }),
   r537TaskId:task.taskId,
  },
 });
 assert.equal(ok.status,200,JSON.stringify(ok.json));
 assert.equal(ok.json.deposited,true);
 assert.equal(ok.json.importMode,'PRIVATE_KEY');
 assert.equal(ok.json.r537?.error,undefined);
 assert.equal(ok.json.r537?.status,'OWNER_ADDRESS_VERIFIED');
 assert.equal(r537Migration.get(task.taskId).status,'OWNER_ADDRESS_VERIFIED');
});

test('real Windows CurrentUser DPAPI seal/unseal roundtrip',{
 timeout:60000,
 skip:process.platform!=='win32'?'requires win32 CurrentUser DPAPI':false,
},()=>{
 const dpapi=createWindowsDpapi();
 assert.equal(dpapi.kind,'windows-dpapi-current-user');
 const password=randomBytes(32).toString('base64url');
 const sealed=sealPasswordForDisk(password,dpapi);
 assert.match(sealed,new RegExp('^'+DPAPI_PASSWORD_PREFIX));
 assert.equal(sealed.includes(password),false);
 const opened=unsealPasswordFromDisk(sealed+'\n',dpapi);
 assert.equal(opened,password);
});
