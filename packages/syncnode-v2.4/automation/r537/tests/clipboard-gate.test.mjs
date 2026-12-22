import test from 'node:test';
import assert from 'node:assert/strict';
import {createHandoffTask,applyEvent} from '../handoff-state.mjs';
import {assertClipboardCaptureAllowed,markExportCopyConfirmed} from '../authorized-export-gate.mjs';
import {captureAuthorizedClipboard,clearClipboardIfUnchanged} from '../clipboard-bridge.mjs';
import {validateV3InMemory} from '../v3-memory-validator.mjs';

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

test('clipboard gate blocks before OWNER_EXPORT_CONFIRMED',()=>{
 const task=createHandoffTask({wdaBundleId:'com.facebook.WebDriverAgentRunner.xctrunner'});
 applyEvent(task,'DEVICE_AUTHORIZED',{deviceId:'ab'.repeat(32)});
 applyEvent(task,'OWNER_VERIFIED',{ownerBase58:'TOwner'});
 applyEvent(task,'TRONLINK_LAUNCHED');
 applyEvent(task,'EXPORT_PAGE_READY');
 assert.throws(()=>assertClipboardCaptureAllowed(task),{code:'EXPORT_NOT_AUTHORIZED'});
 applyEvent(task,'OWNER_EXPORT_CONFIRMED');
 assert.equal(assertClipboardCaptureAllowed(task),true);
});

test('captureAuthorizedClipboard validates V3 and advances state',async()=>{
 const v3=sampleV3();
 const encoded=Buffer.from(v3,'utf8').toString('base64');
 const driver={
  execute:async()=>{},
  getClipboard:async()=>encoded,
  setClipboard:async()=>{},
 };
 const task=primedTask();
 const cap=await captureAuthorizedClipboard(driver,task);
 assert.equal(task.status,'V3_RECEIVED');
 assert.equal(cap.digestSha256.length,64);
 assert.equal(validateV3InMemory(cap.buffer).ok,true);
 const cleared=await clearClipboardIfUnchanged(driver,cap.buffer);
 assert.equal(cleared.cleared,true);
 cap.buffer.fill(0);
});

test('validateV3InMemory rejects non-v3',()=>{
 assert.throws(()=>validateV3InMemory('{"version":1}'),{code:'INVALID_V3_KEYSTORE'});
 assert.throws(()=>validateV3InMemory(''),{code:'CLIPBOARD_EMPTY'});
});
