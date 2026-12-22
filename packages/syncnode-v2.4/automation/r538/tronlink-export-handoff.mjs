/**
 * R5.38 TronLink export handoff — waits for holder official auth + export confirm.
 * SyncNode does not substitute wallet authentication.
 */
import {IMPORT_MODE} from './migration-state-machine.mjs';

const reject=(code,message)=>Object.assign(Error(message),{code});

/**
 * @param {object} [deps]
 * @param {function} [deps.receiveExport] async () => { importMode, material }
 *   material: PRIVATE_KEY → { privateKeyHex } | V3 → { keystoreUtf8 } (password may arrive later)
 */
export function createTronlinkExportHandoff(deps={}){
 const {receiveExport=null}=deps;

 /**
  * Mark that Windows is waiting; holder must complete TronLink UI.
  */
 function awaitOfficialConfirmation(ctx){
  return {
   status:'EXPORT_CONFIRMATION_REQUIRED',
   taskId:ctx.taskId,
   importMode:ctx.importMode,
   note:'Holder completes TronLink identity auth + official export confirm; SyncNode plan already approved once',
  };
 }

 /**
  * Accept export payload after holder confirmation.
  * @param {object} ctx
  * @param {object} payload
  */
 async function acceptExport(ctx,payload={}){
  if(payload.holderConfirmed!==true){
   throw reject('HOLDER_CONFIRM_REQUIRED','TronLink official export confirmation required');
  }
  if(typeof receiveExport==='function'){
   const got=await receiveExport({ctx,payload});
   return normalizePayload(ctx,got);
  }
  return normalizePayload(ctx,payload);
 }

 function normalizePayload(ctx,payload){
  const mode=payload.importMode||ctx.importMode;
  if(mode===IMPORT_MODE.PRIVATE_KEY){
   const privateKeyHex=payload.privateKeyHex||payload.material?.privateKeyHex;
   if(typeof privateKeyHex!=='string'){
    throw reject('PRIVATE_KEY_REQUIRED','privateKeyHex required after export');
   }
   return {
    importMode:IMPORT_MODE.PRIVATE_KEY,
    privateKeyHex,
    holderConfirmed:true,
   };
  }
  if(mode===IMPORT_MODE.V3_KEYSTORE){
   const keystoreUtf8=payload.keystoreUtf8||payload.keystore||payload.material?.keystoreUtf8;
   if(typeof keystoreUtf8!=='string'){
    throw reject('V3_REQUIRED','keystoreUtf8 required after export');
   }
   return {
    importMode:IMPORT_MODE.V3_KEYSTORE,
    keystoreUtf8,
    password:typeof payload.password==='string'?payload.password:undefined,
    holderConfirmed:true,
   };
  }
  throw reject('IMPORT_MODE','importMode mismatch');
 }

 return {awaitOfficialConfirmation,acceptExport};
}
