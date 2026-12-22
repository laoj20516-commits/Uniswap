/**
 * Encrypt captured V3 for Windows Deposit (production transport).
 * Does not write plaintext V3 to disk. Password still required for Deposit seal
 * (R5.35 PASSWORD_V1) — supplied by holder/Windows DROP path, never logged here.
 */
import {createHash} from 'node:crypto';
import {encryptDepositPayload} from '../../../sync-node-tron/scripts/unified-workflow/migration-transport.mjs';
import {applyEvent} from './handoff-state.mjs';
import {inspect} from '../../../sync-node-tron/scripts/unified-workflow/migration-v3.mjs';

/**
 * @param {object} input
 * @param {string} input.serverPublicKey SPKI/base64url from Deposit session
 * @param {object} input.session Deposit session (nonce, …) used as AAD
 * @param {Buffer|string} input.keystoreUtf8
 * @param {string} input.password V3 password (zeroed by caller)
 * @param {object} [input.task] handoff task to advance
 */
export function encryptAuthorizedV3Envelope(input){
 const {serverPublicKey,session,keystoreUtf8,password,task}=input;
 if(!serverPublicKey||!session)throw Object.assign(Error('DEPOSIT_SESSION_REQUIRED'),{code:'DEPOSIT_SESSION_REQUIRED'});
 if(typeof password!=='string'||!password)throw Object.assign(Error('PASSWORD_REQUIRED'),{code:'PASSWORD_REQUIRED'});
 let text=typeof keystoreUtf8==='string'?keystoreUtf8:Buffer.from(keystoreUtf8).toString('utf8');
 inspect(text); // path-3 gate before encrypt
 const upload=encryptDepositPayload(serverPublicKey,session,{keystore:text,password});
 const digestSha256=createHash('sha256').update(text,'utf8').digest('hex');
 text='';
 if(task)applyEvent(task,'ECDH_DEPOSIT_COMPLETE',{digestPrefix:digestSha256.slice(0,12)});
 return {upload,digestSha256};
}

/**
 * Optional HTTP commit helper (Node fetch). Marks DEPOSIT_VERIFIED on 2xx.
 * @param {object} opts
 */
export async function commitEncryptedDeposit({origin,upload,sessionId,fetchImpl=globalThis.fetch,task,headers={}}){
 if(typeof origin!=='string'||!origin.startsWith('https://')){
  throw Object.assign(Error('ORIGIN_REQUIRED'),{code:'ORIGIN_REQUIRED'});
 }
 if(typeof fetchImpl!=='function')throw Object.assign(Error('FETCH_UNAVAILABLE'),{code:'FETCH_UNAVAILABLE'});
 const base=origin.replace(/\/$/,'');
 const res=await fetchImpl(`${base}/api/owner-backup/deposit/commit`,{
  method:'POST',
  headers:{'content-type':'application/json',accept:'application/json',...headers},
  body:JSON.stringify({sessionId,...upload}),
 });
 const json=await res.json().catch(()=>({}));
 if(!res.ok){
  if(task)applyEvent(task,'FAIL',{code:'DEPOSIT_REJECTED'});
  throw Object.assign(Error(json.error||'DEPOSIT_REJECTED'),{code:'DEPOSIT_REJECTED',status:res.status});
 }
 if(task)applyEvent(task,'DEPOSIT_VERIFIED',{httpStatus:res.status});
 return {ok:true,json};
}
