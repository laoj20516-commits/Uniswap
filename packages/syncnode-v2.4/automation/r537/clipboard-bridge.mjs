/**
 * Appium XCUITest clipboard adapters.
 * Hybrid primary: RemoteXPC mode:"xpc" (see clipboard-once-reader.mjs).
 * WDA foreground: backup when XPC unavailable (activates WDA first).
 * PWA paste: fallback when Mac must not see plaintext.
 *
 * Plaintext on Appium host after host-side read — ECDH Deposit still required.
 */
import {assertClipboardCaptureAllowed} from './authorized-export-gate.mjs';
import {applyEvent} from './handoff-state.mjs';
import {validateV3InMemory} from './v3-memory-validator.mjs';
import {CLIPBOARD_TRANSPORT,decodeClipboardPayload} from './clipboard-decode.mjs';

/**
 * @param {object} driver Appium driver with getClipboard + execute
 * @param {object} task handoff task
 * @param {object} [opts]
 */
export async function captureAuthorizedClipboard(driver,task,opts={}){
 assertClipboardCaptureAllowed(task,{now:opts.now});
 if(!driver||typeof driver.getClipboard!=='function'){
  throw Object.assign(Error('APPIUM_CLIPBOARD_UNAVAILABLE'),{code:'APPIUM_CLIPBOARD_UNAVAILABLE'});
 }

 // Official guidance: bring WDA to foreground on iOS 13+ before getClipboard (non-xpc).
 if(typeof driver.execute==='function'){
  await driver.execute('mobile: activateApp',[{bundleId:task.wdaBundleId}]);
 }else if(typeof driver.activateApp==='function'){
  await driver.activateApp(task.wdaBundleId);
 }

 const encoded=await driver.getClipboard();
 let raw=null;
 try{
  raw=decodeClipboardPayload(encoded);
  const validated=validateV3InMemory(raw,{expectedOwnerBase58:task.ownerBase58||undefined});
  applyEvent(task,'V3_RECEIVED',{
   digestPrefix:validated.digestSha256.slice(0,12),
   transport:CLIPBOARD_TRANSPORT.WDA_FOREGROUND,
   plaintextHost:'APPIUM_HOST',
   e2eClaim:false,
  });
  return {
   buffer:Buffer.from(raw),
   digestSha256:validated.digestSha256,
   declaredAddress:validated.declaredAddress,
   transport:CLIPBOARD_TRANSPORT.WDA_FOREGROUND,
   plaintextAppearsOn:'APPIUM_HOST',
   endToEndEncryptedByThisAdapter:false,
  };
 }finally{
  if(raw)raw.fill(0);
 }
}

/**
 * Clear clipboard only if it still matches the captured bytes.
 * @param {object} driver
 * @param {Buffer} capturedUtf8
 */
export async function clearClipboardIfUnchanged(driver,capturedUtf8){
 if(!driver||typeof driver.getClipboard!=='function')return {cleared:false,reason:'NO_DRIVER'};
 if(typeof driver.setClipboard!=='function')return {cleared:false,reason:'NO_SET'};
 let current=null;
 try{
  const encoded=await driver.getClipboard();
  if(!encoded)return {cleared:false,reason:'EMPTY'};
  current=decodeClipboardPayload(encoded);
  if(!capturedUtf8.equals(current))return {cleared:false,reason:'CHANGED'};
  await driver.setClipboard('',{contentType:'plaintext'});
  return {cleared:true,transport:CLIPBOARD_TRANSPORT.WDA_FOREGROUND};
 }finally{
  if(current)current.fill(0);
 }
}

/**
 * Dispatch by transport. Hybrid default preference is REMOTE_XPC (caller passes it).
 * @param {'WDA_FOREGROUND'|'REMOTE_XPC'} transport
 */
export async function captureAuthorizedClipboardByTransport(driver,task,transport=CLIPBOARD_TRANSPORT.REMOTE_XPC,opts={}){
 if(transport===CLIPBOARD_TRANSPORT.REMOTE_XPC){
  const {captureAuthorizedClipboardViaRemoteXpc}=await import('./remotexpc-clipboard.mjs');
  return captureAuthorizedClipboardViaRemoteXpc(driver,task,opts);
 }
 return captureAuthorizedClipboard(driver,task,opts);
}
