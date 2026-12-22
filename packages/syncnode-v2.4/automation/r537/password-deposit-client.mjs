/**
 * Node helpers for Hybrid password-only ECDH (PWA ↔ Windows Deposit session).
 * Distinct from Mac clipboard path and from full {keystore,password} deposit.
 */
import {
 encryptPasswordOnlyPayload,
 decryptPasswordOnlyPayload,
 PASSWORD_ONLY_TYPE,
 PASSWORD_ONLY_TRANSPORT_INFO,
} from '../../../sync-node-tron/scripts/unified-workflow/migration-transport.mjs';
import {onlyKeys} from '../../../sync-node-tron/scripts/unified-workflow/policy.mjs';

export {PASSWORD_ONLY_TYPE,PASSWORD_ONLY_TRANSPORT_INFO};

/**
 * @param {string} serverPublicKey
 * @param {object} session
 * @param {{password:string,taskId:string,backupHash:string}} material
 */
export function sealPasswordOnly(serverPublicKey,session,material){
 return encryptPasswordOnlyPayload(serverPublicKey,session,material);
}

/**
 * @returns {{type:string,password:string,taskId:string,backupHash:string}}
 */
export function openPasswordOnly(privateKey,session,upload){
 const buf=decryptPasswordOnlyPayload(privateKey,session,upload);
 let parsed;
 try{
  parsed=JSON.parse(buf.toString('utf8'));
 }finally{
  if(Buffer.isBuffer(buf))buf.fill(0);
 }
 onlyKeys(parsed,['type','password','taskId','backupHash']);
 if(parsed.type!==PASSWORD_ONLY_TYPE){
  throw Object.assign(Error('PASSWORD_ONLY type required'),{code:'PASSWORD_ONLY_TYPE'});
 }
 if(typeof parsed.password!=='string'||!parsed.password){
  throw Object.assign(Error('password required'),{code:'PASSWORD_REQUIRED'});
 }
 if(typeof parsed.taskId!=='string'||!parsed.taskId){
  throw Object.assign(Error('taskId required'),{code:'TASK_MISMATCH'});
 }
 if(typeof parsed.backupHash!=='string'||!/^[0-9a-f]{64}$/i.test(parsed.backupHash)){
  throw Object.assign(Error('backupHash required'),{code:'BACKUP_HASH_MISMATCH'});
 }
 return {
  type:PASSWORD_ONLY_TYPE,
  password:parsed.password,
  taskId:parsed.taskId,
  backupHash:parsed.backupHash.toLowerCase(),
 };
}
