import test from 'node:test';
import assert from 'node:assert/strict';
import {createHandoffTask,applyEvent} from '../handoff-state.mjs';
import {markExportCopyConfirmed} from '../authorized-export-gate.mjs';
import {authorizeClipboardOnce,assertClipboardOnceAllowed} from '../clipboard-consent-gate.mjs';
import {readClipboardOnce,HYBRID_CLIPBOARD_PRIMARY} from '../clipboard-once-reader.mjs';
import {buildPwaHandoffNotice} from '../pwa-handoff-notifier.mjs';
import {CLIPBOARD_TRANSPORT} from '../clipboard-decode.mjs';
import {createR537MigrationService} from '../r537-migration-service.mjs';

function sampleV3(){
 return JSON.stringify({
  version:3,
  crypto:{
   cipher:'aes-128-ctr',
   ciphertext:'ab'.repeat(32),
   cipherparams:{iv:'cd'.repeat(16)},
   mac:'ef'.repeat(32),
   kdf:'scrypt',
   kdfparams:{dklen:32,n:65536,r:8,p:1,salt:'11'.repeat(16)},
  },
 });
}

function primed(){
 const task=createHandoffTask({wdaBundleId:'com.facebook.WebDriverAgentRunner.xctrunner'});
 applyEvent(task,'DEVICE_AUTHORIZED',{deviceId:'ab'.repeat(32)});
 applyEvent(task,'OWNER_VERIFIED',{ownerBase58:'TOwner'});
 applyEvent(task,'TRONLINK_LAUNCHED');
 applyEvent(task,'EXPORT_PAGE_READY');
 applyEvent(task,'OWNER_EXPORT_CONFIRMED');
 markExportCopyConfirmed(task,applyEvent);
 return task;
}

test('hybrid primary transport is REMOTE_XPC',()=>{
 assert.equal(HYBRID_CLIPBOARD_PRIMARY,CLIPBOARD_TRANSPORT.REMOTE_XPC);
});

test('clipboard once requires authorize; second read rejected',()=>{
 const task=primed();
 assert.throws(()=>assertClipboardOnceAllowed(task),{code:'CLIPBOARD_ONCE_REQUIRED'});
 const a=authorizeClipboardOnce(task,{source:'TEST'});
 assert.ok(a.token);
 assert.equal(a.taskId,task.taskId);
 assert.equal(a.nonce,task.nonce);
 assertClipboardOnceAllowed(task,{expectedToken:a.token});
 task.clipboardOnce.consumedAt=new Date().toISOString();
 assert.throws(()=>assertClipboardOnceAllowed(task),{code:'CLIPBOARD_ONCE_CONSUMED'});
});

test('readClipboardOnce uses mode xpc and advances to V3_VALIDATED',async()=>{
 const v3=sampleV3();
 const encoded=Buffer.from(v3,'utf8').toString('base64');
 let gets=0;
 const driver={
  execute:async(cmd,args)=>{
   if(cmd==='mobile: getClipboard'){
    gets+=1;
    assert.equal(args[0].mode,'xpc');
    return encoded;
   }
   if(cmd==='mobile: setClipboard')return;
  },
 };
 const task=primed();
 authorizeClipboardOnce(task,{transportPreferred:CLIPBOARD_TRANSPORT.REMOTE_XPC});
 const out=await readClipboardOnce({
  driver,
  task,
  strictXpc:true,
  caps:{remoteXpcTunnelReady:true,platformVersion:'18.2'},
 });
 assert.equal(out.transport,CLIPBOARD_TRANSPORT.REMOTE_XPC);
 assert.equal(out.strictXpc,true);
 assert.equal(out.cleared.secondGet,false);
 assert.equal(gets,1,'strict once-read must not getClipboard twice');
 assert.equal(out.pwaPasteRequired,false);
 assert.equal(task.status,'V3_VALIDATED');
 assert.ok(task.clipboardOnce.consumedAt);
 out.capture.buffer.fill(0);
});

test('strictXpc refuses WDA fallback when tunnel missing',async()=>{
 const task=primed();
 authorizeClipboardOnce(task,{transportPreferred:CLIPBOARD_TRANSPORT.REMOTE_XPC});
 const driver={execute:async()=>{throw Object.assign(Error('no'),{code:'APPIUM_XPC_UNAVAILABLE'});}};
 await assert.rejects(
  ()=>readClipboardOnce({
   driver,
   task,
   strictXpc:true,
   caps:{remoteXpcTunnelReady:true,platformVersion:'18.2'},
  }),
  {code:'APPIUM_XPC_UNAVAILABLE'},
 );
});

test('PWA handoff notice hides paste when V3 already validated',()=>{
 const task=primed();
 applyEvent(task,'V3_RECEIVED',{digestPrefix:'abc'});
 applyEvent(task,'V3_VALIDATED',{digestPrefix:'abc'});
 const digest='ab'.repeat(32);
 const n=buildPwaHandoffNotice(task,{digestSha256:digest});
 assert.equal(n.ui.showPasswordOnly,true);
 assert.equal(n.ui.showPasteButton,false);
 assert.equal(n.backupHash,digest);
 assert.equal(n.plaintextPolicy.macMaySeePlaintext,true);
});

test('service stash after ingest enables password-deposit handoff (not ecdh-upload)',()=>{
 const svc=createR537MigrationService({});
 const view=svc.create({
  deviceId:'aa'.repeat(32),
  ownerBase58:'TCbZ6avoQM3istBw1AbyU5598aze5aibwd',
  importMode:'V3_KEYSTORE',
 });
 svc.markExportPageReady(view.taskId,{source:'APPIUM_XCUITEST_ACTIVATE_APP'});
 svc.confirmOwnerExport(view.taskId);
 svc.confirmCopy(view.taskId);
 const v3=sampleV3();
 const ingested=svc.ingestPwaV3(view.taskId,v3);
 assert.ok(svc.hasV3Stash(view.taskId));
 const notice=svc.pwaHandoffNotice(view.taskId);
 assert.equal(notice.ui.showPasswordOnly,true);
 assert.equal(notice.xpcV3Ready,true);
 assert.equal(notice.passwordDepositReady,true);
 assert.ok(ingested.digestSha256);
 assert.throws(
  ()=>svc.buildEcdhUpload(view.taskId,{password:'x'}),
  {code:'KEYSTORE_REQUIRED_USE_PASSWORD_DEPOSIT'},
 );
});
