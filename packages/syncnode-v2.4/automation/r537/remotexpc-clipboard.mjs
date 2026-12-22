/**
 * R5.37 — Independent RemoteXPC XPC Clipboard adapter (parallel to WDA foreground).
 *
 * Architecture fact (must not be blurred):
 * - Appium host (Windows/Mac) reads iPhone system clipboard via RemoteXPC Tunnel + mode:"xpc".
 * - Plaintext V3 appears in the Appium host process memory after read.
 * - This is NOT iPhone→Windows end-to-end encryption by itself.
 * - Secure Deposit still requires P-256 ECDH → HKDF → AES-256-GCM to Windows V2.5.
 *
 * Prerequisites (official Appium XCUITest Driver):
 * - Real iPhone (not simulator)
 * - Valid RemoteXPC Tunnel
 * - iOS 18+ for RemoteXPC Tunnel (per Appium remotexpc-tunnels-real-devices guide)
 *
 * Same authorization gate as WDA path: EXPORT_COPY_CONFIRMED only.
 */
import {assertClipboardCaptureAllowed} from './authorized-export-gate.mjs';
import {applyEvent} from './handoff-state.mjs';
import {validateV3InMemory} from './v3-memory-validator.mjs';
import {CLIPBOARD_TRANSPORT,decodeClipboardPayload} from './clipboard-decode.mjs';

export const REMOTE_XPC_MIN_IOS='18';

/**
 * @param {object} caps session capabilities / selector meta
 */
export function assertRemoteXpcPrerequisites(caps={}){
 if(caps.platformName&&String(caps.platformName).toLowerCase()!=='ios'){
  throw Object.assign(Error('REMOTE_XPC_IOS_ONLY'),{code:'REMOTE_XPC_IOS_ONLY'});
 }
 if(caps.udid===false||caps.isSimulator===true){
  throw Object.assign(Error('REMOTE_XPC_REAL_DEVICE_REQUIRED'),{code:'REMOTE_XPC_REAL_DEVICE_REQUIRED'});
 }
 if(caps.remoteXpcTunnelReady!==true&&caps.skipTunnelCheck!==true){
  throw Object.assign(Error('REMOTE_XPC_TUNNEL_REQUIRED'),{code:'REMOTE_XPC_TUNNEL_REQUIRED'});
 }
 const ver=caps.platformVersion||caps.iosVersion;
 if(ver!=null){
  const major=parseInt(String(ver).split('.')[0],10);
  if(Number.isFinite(major)&&major<18){
   throw Object.assign(Error('REMOTE_XPC_IOS18_REQUIRED'),{code:'REMOTE_XPC_IOS18_REQUIRED',platformVersion:ver});
  }
 }
 return true;
}

/**
 * Read clipboard via mobile: getClipboard with mode:"xpc".
 * @param {object} driver
 * @param {object} task
 * @param {object} [opts]
 * @param {object} [opts.caps] RemoteXPC prerequisites
 * @param {string} [opts.contentType]
 */
export async function captureAuthorizedClipboardViaRemoteXpc(driver,task,opts={}){
 assertClipboardCaptureAllowed(task,{now:opts.now});
 assertRemoteXpcPrerequisites(opts.caps||task.remoteXpc||{});
 if(!driver||typeof driver.execute!=='function'){
  throw Object.assign(Error('APPIUM_XPC_UNAVAILABLE'),{code:'APPIUM_XPC_UNAVAILABLE'});
 }

 // Official execute method — do not activate WDA foreground for this adapter.
 const encoded=await driver.execute('mobile: getClipboard',[{
  contentType:opts.contentType||'plaintext',
  mode:'xpc',
 }]);

 let raw=null;
 try{
  raw=decodeClipboardPayload(encoded);
  const validated=validateV3InMemory(raw,{expectedOwnerBase58:task.ownerBase58||undefined});
  applyEvent(task,'V3_RECEIVED',{
   digestPrefix:validated.digestSha256.slice(0,12),
   transport:CLIPBOARD_TRANSPORT.REMOTE_XPC,
   plaintextHost:'APPIUM_HOST',
   e2eClaim:false,
  });
  return {
   buffer:Buffer.from(raw),
   digestSha256:validated.digestSha256,
   declaredAddress:validated.declaredAddress,
   transport:CLIPBOARD_TRANSPORT.REMOTE_XPC,
   plaintextAppearsOn:'APPIUM_HOST',
   endToEndEncryptedByThisAdapter:false,
   note:'RemoteXPC delivers clipboard to Appium host; ECDH Deposit still required for Windows',
  };
 }finally{
  if(raw)raw.fill(0);
 }
}

/**
 * Clear via mobile: setClipboard mode xpc only if payload still matches.
 * WARNING: performs a second getClipboard — forbidden for R5.37.1 evidence A strict once-read.
 * Prefer blankRemoteXpcClipboardAfterOnceRead for evidence A.
 */
export async function clearRemoteXpcClipboardIfUnchanged(driver,capturedUtf8,opts={}){
 if(!driver||typeof driver.execute!=='function')return {cleared:false,reason:'NO_EXECUTE'};
 let current=null;
 try{
  const encoded=await driver.execute('mobile: getClipboard',[{
   contentType:opts.contentType||'plaintext',
   mode:'xpc',
  }]);
  if(!encoded)return {cleared:false,reason:'EMPTY'};
  current=decodeClipboardPayload(encoded);
  if(!capturedUtf8.equals(current))return {cleared:false,reason:'CHANGED'};
  await driver.execute('mobile: setClipboard',[{
   content:'',
   contentType:'plaintext',
   mode:'xpc',
  }]);
  return {cleared:true,transport:CLIPBOARD_TRANSPORT.REMOTE_XPC};
 }finally{
  if(current)current.fill(0);
 }
}

/**
 * Strict once-read cleanup: setClipboard empty via xpc — does NOT call getClipboard again.
 */
export async function blankRemoteXpcClipboardAfterOnceRead(driver,opts={}){
 if(!driver||typeof driver.execute!=='function')return {cleared:false,reason:'NO_EXECUTE',secondGet:false};
 await driver.execute('mobile: setClipboard',[{
  content:'',
  contentType:opts.contentType||'plaintext',
  mode:'xpc',
 }]);
 return {cleared:true,transport:CLIPBOARD_TRANSPORT.REMOTE_XPC,secondGet:false};
}

/** Desensitized research/evidence descriptor (no secrets). */
export function buildRemoteXpcAdapterMeta(){
 return {
  adapter:'REMOTE_XPC_CLIPBOARD',
  parallelWith:['WDA_FOREGROUND','PWA_CLIPBOARD'],
  role:'iphone_system_clipboard_handoff',
  notRole:'e2e_encryption_to_windows',
  complements:['P-256 ECDH','HKDF-SHA256','AES-256-GCM','Windows V2.5 Deposit'],
  requirements:{realDevice:true,remoteXpcTunnel:true,iosMinMajor:18},
  references:[
   'https://appium.github.io/appium-xcuitest-driver/latest/reference/execute-methods/',
   'https://github.com/appium/appium-xcuitest-driver/blob/master/docs/guides/remotexpc-tunnels-real-devices.md',
  ],
 };
}
