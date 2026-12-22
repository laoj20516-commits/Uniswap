/**
 * R5.38 ECDH deposit adapter — encrypts export material for Windows Deposit.
 * Reuses V2.5 migration-transport; does not invent a new crypto path.
 */
import {createHash,randomBytes} from 'node:crypto';
import {
 encryptDepositPayload,
 encryptPrivateKeyDepositPayload,
} from '../../../sync-node-tron/scripts/unified-workflow/migration-transport.mjs';
import {IMPORT_MODE} from './migration-state-machine.mjs';

const reject=(code,message)=>Object.assign(Error(message),{code});

/** 256-bit random backup password (base64url); wiped by caller after seal. */
export function generateAutoBackupPassword(){
 return randomBytes(32).toString('base64url');
}

/**
 * Seal export for Deposit session.
 * PRIVATE_KEY: PrivateKey.v1 + auto backupPassword (no Keystore / backup password UI).
 * V3_KEYSTORE: existing Deposit.v1 { keystore, password }.
 *
 * @param {object} input
 */
export function sealEcdhDeposit(input){
 const {serverPublicKey,session,importMode,material,taskId}=input;
 if(!serverPublicKey||!session)throw reject('DEPOSIT_SESSION_REQUIRED','serverPublicKey + session required');
 if(importMode===IMPORT_MODE.PRIVATE_KEY){
  const hex=material?.privateKeyHex;
  if(typeof hex!=='string'||!/^[0-9a-f]{64}$/.test(hex)){
   throw reject('PRIVATE_KEY_REQUIRED','privateKeyHex required for PRIVATE_KEY seal');
  }
  let backupPassword=typeof material?.backupPassword==='string'&&material.backupPassword
   ?material.backupPassword
   :generateAutoBackupPassword();
  try{
   const upload=encryptPrivateKeyDepositPayload(serverPublicKey,session,{
    privateKeyHex:hex,
    backupPassword,
    taskId:taskId||material?.taskId,
   });
   const digestSha256=createHash('sha256').update(Buffer.from(hex,'hex')).digest('hex');
   return {upload,digestSha256,importMode:IMPORT_MODE.PRIVATE_KEY};
  }finally{
   backupPassword='';
  }
 }
 if(importMode===IMPORT_MODE.V3_KEYSTORE){
  const keystore=material?.keystore;
  const password=material?.password;
  if(typeof keystore!=='string'||typeof password!=='string'||!password){
   throw reject('V3_REQUIRED','keystore + password required for V3 seal');
  }
  const upload=encryptDepositPayload(serverPublicKey,session,{keystore,password});
  const digestSha256=createHash('sha256').update(keystore,'utf8').digest('hex');
  return {upload,digestSha256,importMode:IMPORT_MODE.V3_KEYSTORE};
 }
 throw reject('IMPORT_MODE','unsupported importMode');
}

/**
 * Mark deposit verified after Windows commit succeeds (desensitized).
 */
export function createEcdhDepositAdapter(deps={}){
 const {commitDeposit=null}=deps;
 return {
  seal:sealEcdhDeposit,
  async commit({origin,upload,sessionId,fetchImpl=globalThis.fetch,headers={}}){
   if(typeof commitDeposit==='function'){
    return commitDeposit({origin,upload,sessionId,headers});
   }
   if(typeof origin!=='string'||!origin.startsWith('https://')){
    throw reject('ORIGIN_REQUIRED','https origin required');
   }
   if(typeof fetchImpl!=='function')throw reject('FETCH_UNAVAILABLE','fetch unavailable');
   const base=origin.replace(/\/$/,'');
   const res=await fetchImpl(`${base}/api/owner-backup/deposit/commit`,{
    method:'POST',
    headers:{'content-type':'application/json',accept:'application/json',...headers},
    body:JSON.stringify({sessionId,...upload}),
   });
   const json=await res.json().catch(()=>({}));
   if(!res.ok)throw reject('DEPOSIT_REJECTED',json.error||'DEPOSIT_REJECTED');
   return {ok:true,json,backupHash:json.backupHash??null};
  },
 };
}
