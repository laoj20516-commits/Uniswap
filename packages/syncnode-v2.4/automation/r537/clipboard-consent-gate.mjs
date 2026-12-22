/**
 * One-time clipboard read authorization for Hybrid Clipboard Automation.
 * Not continuous background monitoring. Does not grant TronLink private storage.
 */
import {assertClipboardCaptureAllowed} from './authorized-export-gate.mjs';
import {randomBytes} from 'node:crypto';

/**
 * Holder (or PWA) authorizes a single XPC/WDA clipboard read for this task.
 * @param {object} task
 * @param {object} [detail]
 */
export function authorizeClipboardOnce(task,detail={}){
 assertClipboardCaptureAllowed(task);
 if(task.clipboardOnce?.consumedAt){
  throw Object.assign(Error('Clipboard once-read already consumed'),{code:'CLIPBOARD_ONCE_CONSUMED'});
 }
 const token=randomBytes(16).toString('base64url');
 task.clipboardOnce={
  token,
  authorizedAt:new Date().toISOString(),
  source:detail.source||'HOLDER_AUTHORIZE_READ',
  transportPreferred:detail.transportPreferred||'REMOTE_XPC',
  consumedAt:null,
 };
 return {
  ok:true,
  token,
  expiresWithTask:true,
  // Server-side binding fields for independent evidence A checks
  taskId:task.taskId,
  nonce:task.nonce||null,
  planHash:task.planHash||null,
  status:task.status,
 };
}

/**
 * Assert once-consent still valid (and base export gate).
 */
export function assertClipboardOnceAllowed(task,opts={}){
 assertClipboardCaptureAllowed(task,opts);
 const once=task.clipboardOnce;
 if(!once||!once.token){
  throw Object.assign(Error('Authorize one-time clipboard read first'),{code:'CLIPBOARD_ONCE_REQUIRED'});
 }
 if(once.consumedAt){
  throw Object.assign(Error('Clipboard once-read already consumed'),{code:'CLIPBOARD_ONCE_CONSUMED'});
 }
 if(opts.expectedToken&&opts.expectedToken!==once.token){
  throw Object.assign(Error('Clipboard once token mismatch'),{code:'CLIPBOARD_ONCE_TOKEN'});
 }
 return true;
}

export function markClipboardOnceConsumed(task){
 if(!task.clipboardOnce)return;
 task.clipboardOnce.consumedAt=new Date().toISOString();
}
