/**
 * One-shot clipboard reader — Hybrid Clipboard Automation.
 *
 * Evidence A (R5.37.1): strictXpc=true — RemoteXPC only, no WDA fallback,
 * no second getClipboard on clear.
 *
 * Non-strict (research): may fall back to WDA foreground.
 */
import {assertClipboardOnceAllowed,markClipboardOnceConsumed} from './clipboard-consent-gate.mjs';
import {
 captureAuthorizedClipboardByTransport,
 clearClipboardIfUnchanged,
} from './clipboard-bridge.mjs';
import {CLIPBOARD_TRANSPORT} from './clipboard-decode.mjs';
import {validateClipboardV3Structure} from './clipboard-v3-validator.mjs';
import {
 blankRemoteXpcClipboardAfterOnceRead,
 clearRemoteXpcClipboardIfUnchanged,
} from './remotexpc-clipboard.mjs';
import {applyEvent} from './handoff-state.mjs';

export const HYBRID_CLIPBOARD_PRIMARY=CLIPBOARD_TRANSPORT.REMOTE_XPC;
export const HYBRID_CLIPBOARD_FALLBACK=CLIPBOARD_TRANSPORT.WDA_FOREGROUND;

/**
 * @param {object} opts
 * @param {object} opts.driver
 * @param {object} opts.task
 * @param {object} [opts.caps]
 * @param {'REMOTE_XPC'|'WDA_FOREGROUND'} [opts.transport]
 * @param {string} [opts.onceToken]
 * @param {boolean} [opts.clearAfter=true]
 * @param {boolean} [opts.strictXpc=false] Evidence A: no WDA fallback; blank clear without second get
 * @param {boolean} [opts.allowSecondGetOnClear=false] Only when not strictXpc
 */
export async function readClipboardOnce(opts={}){
 const {
  driver,
  task,
  caps=null,
  onceToken=null,
  clearAfter=true,
  strictXpc=false,
  allowSecondGetOnClear=false,
 }=opts;
 if(!driver||!task)throw Object.assign(Error('driver and task required'),{code:'CLIPBOARD_ONCE_ARGS'});
 assertClipboardOnceAllowed(task,{expectedToken:onceToken||undefined});

 const preferred=strictXpc
  ?CLIPBOARD_TRANSPORT.REMOTE_XPC
  :(opts.transport||task.clipboardOnce?.transportPreferred||HYBRID_CLIPBOARD_PRIMARY);

 let capture;
 let transportUsed=preferred;
 try{
  capture=await captureAuthorizedClipboardByTransport(driver,task,preferred,{caps:caps||{}});
 }catch(e){
  if(
   !strictXpc
   &&preferred===CLIPBOARD_TRANSPORT.REMOTE_XPC
   &&e.code!=='EXPORT_NOT_AUTHORIZED'
   &&e.code!=='CLIPBOARD_ONCE_REQUIRED'
  ){
   if(e.code==='REMOTE_XPC_TUNNEL_REQUIRED'||e.code==='APPIUM_XPC_UNAVAILABLE'||e.code==='CLIPBOARD_EMPTY'){
    transportUsed=HYBRID_CLIPBOARD_FALLBACK;
    capture=await captureAuthorizedClipboardByTransport(driver,task,transportUsed,{caps:caps||{}});
   }else throw e;
  }else throw e;
 }

 if(strictXpc&&transportUsed!==CLIPBOARD_TRANSPORT.REMOTE_XPC){
  throw Object.assign(Error('strict XPC required for evidence A'),{code:'STRICT_XPC_REQUIRED'});
 }

 const validated=validateClipboardV3Structure(capture.buffer,{expectedOwnerBase58:task.ownerBase58||undefined});
 if(task.status==='V3_RECEIVED'){
  applyEvent(task,'V3_VALIDATED',{
   digestPrefix:validated.digestSha256.slice(0,12),
   transport:transportUsed,
   hybrid:strictXpc?'CLIPBOARD_ONCE_STRICT_XPC':'CLIPBOARD_ONCE',
  });
 }

 markClipboardOnceConsumed(task);

 let cleared={cleared:false,secondGet:false};
 if(clearAfter){
  if(transportUsed===CLIPBOARD_TRANSPORT.REMOTE_XPC){
   if(strictXpc||!allowSecondGetOnClear){
    cleared=await blankRemoteXpcClipboardAfterOnceRead(driver);
   }else{
    cleared=await clearRemoteXpcClipboardIfUnchanged(driver,capture.buffer);
    cleared={...cleared,secondGet:true};
   }
  }else{
   cleared=await clearClipboardIfUnchanged(driver,capture.buffer);
  }
 }

 return {
  capture,
  transport:transportUsed,
  digestSha256:validated.digestSha256,
  cleared,
  strictXpc:Boolean(strictXpc),
  plaintextAppearsOn:'APPIUM_HOST',
  pwaPasteRequired:false,
  next:'ECDH_DEPOSIT_THEN_PWA_PASSWORD',
  note:'Mac briefly holds V3 plaintext; ECDH Deposit required before Windows KeyVault',
 };
}
