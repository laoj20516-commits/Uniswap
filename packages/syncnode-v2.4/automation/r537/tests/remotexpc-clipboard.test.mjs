import test from 'node:test';
import assert from 'node:assert/strict';
import {createHandoffTask,applyEvent} from '../handoff-state.mjs';
import {markExportCopyConfirmed} from '../authorized-export-gate.mjs';
import {
 assertRemoteXpcPrerequisites,
 captureAuthorizedClipboardViaRemoteXpc,
 clearRemoteXpcClipboardIfUnchanged,
 buildRemoteXpcAdapterMeta,
 REMOTE_XPC_MIN_IOS,
} from '../remotexpc-clipboard.mjs';
import {captureAuthorizedClipboardByTransport} from '../clipboard-bridge.mjs';
import {CLIPBOARD_TRANSPORT} from '../clipboard-decode.mjs';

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

test('RemoteXPC meta does not claim e2e encryption',()=>{
 const m=buildRemoteXpcAdapterMeta();
 assert.equal(m.notRole,'e2e_encryption_to_windows');
 assert.ok(m.complements.includes('P-256 ECDH'));
 assert.equal(REMOTE_XPC_MIN_IOS,'18');
});

test('RemoteXPC prerequisites: tunnel + iOS 18 + real device',()=>{
 assert.throws(()=>assertRemoteXpcPrerequisites({remoteXpcTunnelReady:false}),{code:'REMOTE_XPC_TUNNEL_REQUIRED'});
 assert.throws(()=>assertRemoteXpcPrerequisites({remoteXpcTunnelReady:true,isSimulator:true}),{code:'REMOTE_XPC_REAL_DEVICE_REQUIRED'});
 assert.throws(()=>assertRemoteXpcPrerequisites({remoteXpcTunnelReady:true,platformVersion:'17.5'}),{code:'REMOTE_XPC_IOS18_REQUIRED'});
 assert.equal(assertRemoteXpcPrerequisites({remoteXpcTunnelReady:true,platformVersion:'18.1'}),true);
});

test('XPC getClipboard path captures V3 and records APPIUM_HOST plaintext',async()=>{
 const v3=sampleV3();
 const encoded=Buffer.from(v3,'utf8').toString('base64');
 const calls=[];
 const driver={
  execute:async(cmd,args)=>{
   calls.push([cmd,args?.[0]]);
   if(cmd==='mobile: getClipboard'){
    assert.equal(args[0].mode,'xpc');
    return encoded;
   }
   if(cmd==='mobile: setClipboard'){
    assert.equal(args[0].mode,'xpc');
    return;
   }
  },
 };
 const task=primedTask();
 const cap=await captureAuthorizedClipboardViaRemoteXpc(driver,task,{
  caps:{remoteXpcTunnelReady:true,platformVersion:'18.2'},
 });
 assert.equal(cap.transport,CLIPBOARD_TRANSPORT.REMOTE_XPC);
 assert.equal(cap.endToEndEncryptedByThisAdapter,false);
 assert.equal(cap.plaintextAppearsOn,'APPIUM_HOST');
 assert.equal(task.status,'V3_RECEIVED');
 assert.ok(!calls.some(c=>c[0]==='mobile: activateApp'));
 const cleared=await clearRemoteXpcClipboardIfUnchanged(driver,cap.buffer);
 assert.equal(cleared.cleared,true);
 cap.buffer.fill(0);
});

test('dispatch helper routes REMOTE_XPC to xpc adapter',async()=>{
 const v3=sampleV3();
 const encoded=Buffer.from(v3,'utf8').toString('base64');
 const driver={
  execute:async(cmd,args)=>{
   if(cmd==='mobile: getClipboard'){
    assert.equal(args[0].mode,'xpc');
    return encoded;
   }
  },
 };
 const task=primedTask();
 const cap=await captureAuthorizedClipboardByTransport(driver,task,CLIPBOARD_TRANSPORT.REMOTE_XPC,{
  caps:{remoteXpcTunnelReady:true,platformVersion:'18.0'},
 });
 assert.equal(cap.transport,CLIPBOARD_TRANSPORT.REMOTE_XPC);
 cap.buffer.fill(0);
});
