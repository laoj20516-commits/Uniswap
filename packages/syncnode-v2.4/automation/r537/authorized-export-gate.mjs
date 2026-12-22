/**
 * Gate: clipboard may be read only after holder-confirmed official export.
 * Never grants TronLink private-storage access.
 */
import {assertNotExpired} from './handoff-state.mjs';

/**
 * @param {object} task handoff task
 * @param {object} [opts]
 */
export function assertClipboardCaptureAllowed(task,opts={}){
 assertNotExpired(task,opts.now??Date.now());
 if(task.ownerApproved!==true||task.exportConfirmed!==true){
  throw Object.assign(Error('EXPORT_NOT_AUTHORIZED'),{code:'EXPORT_NOT_AUTHORIZED'});
 }
 if(task.status!=='OWNER_EXPORT_CONFIRMED'){
  throw Object.assign(Error('INVALID_HANDOFF_STATE'),{code:'INVALID_HANDOFF_STATE',status:task.status});
 }
 // WDA path needs wdaBundleId; XPC path may omit (checked in remotexpc adapter).
 return true;
}

/** Record that holder clicked TronLink「复制」 without advancing past OWNER_EXPORT_CONFIRMED. */
export function markExportCopyConfirmed(task,applyEvent){
 return applyEvent(task,'EXPORT_COPY_CONFIRMED',{source:'HOLDER_COPY_BUTTON'});
}
