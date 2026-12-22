import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {migrationKeyPair} from '../../../../sync-node-tron/scripts/unified-workflow/migration-transport.mjs';
import {PASSWORD_DEPOSIT_ACTION} from '../../../../sync-node-tron/scripts/unified-workflow/owner-backup-deposit.mjs';
import {canonical} from '../../../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {createR537MigrationService} from '../r537-migration-service.mjs';
import {createR537V3Stash} from '../r537-v3-stash.mjs';
import {sealPasswordOnly,openPasswordOnly,PASSWORD_ONLY_TYPE} from '../password-deposit-client.mjs';
import {buildPwaHandoffNotice} from '../pwa-handoff-notifier.mjs';
import {applyEvent,createHandoffTask} from '../handoff-state.mjs';
import {markExportCopyConfirmed} from '../authorized-export-gate.mjs';

function sampleV3(address){
 const body={
  version:3,
  ...(address?{address}:{}),
  crypto:{
   cipher:'aes-128-ctr',
   ciphertext:'ab'.repeat(32),
   cipherparams:{iv:'cd'.repeat(16)},
   mac:'ef'.repeat(32),
   kdf:'scrypt',
   kdfparams:{dklen:32,n:65536,r:8,p:1,salt:'11'.repeat(16)},
  },
 };
 return JSON.stringify(body);
}

function deviceKey(){
 const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
 return {
  publicKey:publicKey.export({format:'der',type:'spki'}).toString('base64'),
  privateKey,
  deviceId:createHash('sha256').update('r537-pwd-test-device').digest('hex'),
 };
}

function signBody(device,body){
 const payload=Buffer.from(canonical(body),'utf8').toString('base64');
 const signature=sign('sha256',Buffer.from(payload,'base64'),device.privateKey).toString('base64');
 return {deviceId:device.deviceId,payload,signature};
}

function primedTask(){
 const task=createHandoffTask({wdaBundleId:'com.facebook.WebDriverAgentRunner.xctrunner'});
 applyEvent(task,'DEVICE_AUTHORIZED',{deviceId:'ab'.repeat(32)});
 applyEvent(task,'OWNER_VERIFIED',{ownerBase58:'TOwner'});
 applyEvent(task,'TRONLINK_LAUNCHED');
 applyEvent(task,'EXPORT_PAGE_READY');
 applyEvent(task,'OWNER_EXPORT_CONFIRMED');
 markExportCopyConfirmed(task,applyEvent);
 return task;
}

test('password-only ECDH roundtrip uses PASSWORD_ONLY type (not full deposit)',()=>{
 const kp=migrationKeyPair();
 const session={
  id:'sess',
  purpose:'SyncNode.V25.OwnerBackup.Deposit',
  deviceId:'aa'.repeat(32),
  ownerAddress:'41'+'ab'.repeat(20),
  nonce:Buffer.alloc(32,7).toString('base64url'),
  expiresAt:Date.now()+60000,
  serverPublicKey:kp.publicKey,
  recipientFingerprint:'x',
 };
 const backupHash='ab'.repeat(32);
 const upload=sealPasswordOnly(kp.publicKey,session,{
  password:'holder-pw',
  taskId:'task-1',
  backupHash,
 });
 const opened=openPasswordOnly(kp.privateKey,session,upload);
 assert.equal(opened.type,PASSWORD_ONLY_TYPE);
 assert.equal(opened.password,'holder-pw');
 assert.equal(opened.taskId,'task-1');
 assert.equal(opened.backupHash,backupHash);
 assert.doesNotMatch(JSON.stringify(upload),/keystore/);
});

test('stash binds task nonce; expired / mismatch rejected',()=>{
 const stash=createR537V3Stash({now:()=>1_000,ttlMs:100});
 const v3=sampleV3();
 const digest=createHash('sha256').update(v3,'utf8').digest('hex');
 stash.put('t1',{keystoreUtf8:v3,digestSha256:digest,taskNonce:'n1',planHash:'p1'});
 const task={taskId:'t1',nonce:'n1',planHash:'p1',expiresAt:2_000};
 stash.assertBound('t1',task,digest);
 try{stash.assertBound('t1',{...task,nonce:'other'},digest);assert.fail('expected NONCE_MISMATCH');}
 catch(e){assert.equal(e.code,'NONCE_MISMATCH');}
 try{stash.assertBound('t1',{...task,taskId:'other'},digest);assert.fail('expected TASK_MISMATCH');}
 catch(e){assert.equal(e.code,'TASK_MISMATCH');}
 let clock=5_000;
 const expired=createR537V3Stash({now:()=>clock,ttlMs:100});
 expired.put('t2',{keystoreUtf8:v3,taskNonce:'n2'});
 clock=5_200;
 try{expired.assertBound('t2',{taskId:'t2',nonce:'n2',expiresAt:9_000});assert.fail('expected STASH_EXPIRED');}
 catch(e){assert.equal(e.code,'STASH_EXPIRED');}
 // task-level expiry (nonce/session window)
 try{stash.assertBound('t1',{...task,expiresAt:500},digest);assert.fail('expected NONCE_EXPIRED');}
 catch(e){assert.equal(e.code,'NONCE_EXPIRED');}
});

test('handoff notice exposes xpcV3Ready + passwordDepositReady; paste still fallback',()=>{
 const task=primedTask();
 applyEvent(task,'V3_RECEIVED',{digestPrefix:'abc'});
 applyEvent(task,'V3_VALIDATED',{digestPrefix:'abc'});
 const digest='cd'.repeat(32);
 const n=buildPwaHandoffNotice(task,{digestSha256:digest,xpcV3Ready:true,passwordDepositReady:true});
 assert.equal(n.xpcV3Ready,true);
 assert.equal(n.passwordDepositReady,true);
 assert.equal(n.ui.showPasswordOnly,true);
 assert.equal(n.productionDefault,'PWA_CLIPBOARD');
 assert.equal(n.plaintextPolicy.passwordViaSeparateEcdh,true);
});

test('passwordDeposit: ready → success; replay rejected; wrong password keeps stash',async()=>{
 const v3=sampleV3();
 const digest=createHash('sha256').update(v3,'utf8').digest('hex');
 let calls=0;
 const backupDeposit={
  commitPasswordOnly(body,stash){
   calls+=1;
   assert.equal(stash.expectedTaskId,view.taskId);
   assert.equal(stash.keystoreUtf8,v3);
   if(calls===1){
    throw Object.assign(Error('Keystore password rejected'),{code:'BACKUP_PASSWORD_REJECTED'});
   }
   return {
    deposited:true,
    backupHash:digest,
    deviceId:'aa'.repeat(32),
    ownerAddress:'41'+'11'.repeat(20),
    passwordOnly:true,
   };
  },
 };
 const svc=createR537MigrationService({backupDeposit});
 const view=svc.create({
  deviceId:'aa'.repeat(32),
  ownerHex41:'41'+'11'.repeat(20),
 });
 svc.markExportPageReady(view.taskId,{source:'APPIUM_XCUITEST_ACTIVATE_APP'});
 svc.confirmOwnerExport(view.taskId);
 svc.confirmCopy(view.taskId);
 svc.ingestPwaV3(view.taskId,v3);
 assert.equal(svc.hasV3Stash(view.taskId),true);
 const notice=svc.pwaHandoffNotice(view.taskId);
 assert.equal(notice.xpcV3Ready,true);
 assert.equal(notice.backupHash,digest);

 await assert.rejects(()=>svc.passwordDeposit(view.taskId,{fake:true}),{code:'BACKUP_PASSWORD_REJECTED'});
 assert.equal(svc.hasV3Stash(view.taskId),true,'wrong password must not consume stash');

 const out=await svc.passwordDeposit(view.taskId,{ok:true});
 assert.equal(out.deposited,true);
 assert.equal(out.passwordOnly,true);
 assert.equal(svc.hasV3Stash(view.taskId),false);

 await assert.rejects(()=>svc.passwordDeposit(view.taskId,{ok:true}),{code:'DEPOSIT_REPLAY'});
});

test('buildEcdhUpload refuses missing keystore (must use password-deposit)',()=>{
 const svc=createR537MigrationService({});
 const view=svc.create({
  deviceId:'aa'.repeat(32),
  ownerBase58:'TCbZ6avoQM3istBw1AbyU5598aze5aibwd',
 });
 svc.markExportPageReady(view.taskId,{source:'APPIUM'});
 svc.confirmOwnerExport(view.taskId);
 svc.confirmCopy(view.taskId);
 svc.ingestPwaV3(view.taskId,sampleV3());
 assert.throws(
  ()=>svc.buildEcdhUpload(view.taskId,{serverPublicKey:'x',session:{},password:'pw'}),
  {code:'KEYSTORE_REQUIRED_USE_PASSWORD_DEPOSIT'},
 );
});

test('status does not claim XPC as production default',()=>{
 const svc=createR537MigrationService({});
 const st=svc.status();
 assert.match(st.hybridClipboard,/NOT_DEFAULT/);
 assert.equal(st.stage,'R5.37.1_PASSWORD_ONLY_COMPLETION');
 assert.equal(st.lines.clipboardProductionDefault,'PWA_CLIPBOARD');
 assert.match(st.lines.passwordDeposit,/R5\.37\.1/);
 assert.equal(st.lines.ecdhUploadPasswordOnly,'SUPPORTED_VIA_PAYLOAD_TYPE');
 assert.equal(st.lines.crossNetworkGate,'R5.37_WIRELESS_CROSS_NETWORK_MAC_HOST');
});

test('passwordDeposit owner mismatch does not consume stash',async()=>{
 const v3=sampleV3();
 const svc=createR537MigrationService({
  backupDeposit:{
   commitPasswordOnly(){
    throw Object.assign(Error('Derived Owner does not match'),{code:'BACKUP_ADDRESS_MISMATCH'});
   },
  },
 });
 const view=svc.create({
  deviceId:'aa'.repeat(32),
  ownerBase58:'TCbZ6avoQM3istBw1AbyU5598aze5aibwd',
 });
 svc.markExportPageReady(view.taskId,{source:'APPIUM'});
 svc.confirmOwnerExport(view.taskId);
 svc.confirmCopy(view.taskId);
 svc.ingestPwaV3(view.taskId,v3);
 await assert.rejects(()=>svc.passwordDeposit(view.taskId,{}),{code:'BACKUP_ADDRESS_MISMATCH'});
 assert.equal(svc.hasV3Stash(view.taskId),true);
});

test('PASSWORD_DEPOSIT_ACTION is stable for device envelopes',()=>{
 assert.equal(PASSWORD_DEPOSIT_ACTION,'/api/r537/migration/password-deposit');
 // sign helper smoke (device envelope shape)
 const d=deviceKey();
 const env=signBody(d,{
  deviceId:d.deviceId,
  action:PASSWORD_DEPOSIT_ACTION,
  timestamp:Date.now(),
  nonce:'n'.repeat(16),
  depositId:'deposit',
  backupHash:'ab'.repeat(32),
  taskId:'task',
  upload:{publicKey:'x',iv:'y',ciphertext:'z'},
 });
 assert.equal(env.deviceId,d.deviceId);
 assert.ok(env.payload&&env.signature);
});
