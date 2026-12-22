/**
 * R5.38 Private Key Adapter — direct import path (no Keystore password).
 * TronLink official export → holder handoff → ECDH → deriveAddress(P) == Wallet A.
 */
import {createHash} from 'node:crypto';
import {normalizePrivateKeyInput,deriveOwnerHex41,base58FromHex41} from '../../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {hexAddress} from '../../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {IMPORT_MODE} from './migration-state-machine.mjs';

const reject=(code,message)=>Object.assign(Error(message),{code});

/**
 * Normalize and derive address from raw private key hex (or 0x-prefixed).
 * Caller must wipe returned material via wipe().
 * @param {string|Buffer} privateKeyMaterial
 */
export function ingestPrivateKeyMaterial(privateKeyMaterial){
 let hex;
 try{
  const raw=Buffer.isBuffer(privateKeyMaterial)
   ?privateKeyMaterial.toString('utf8')
   :String(privateKeyMaterial??'');
  hex=normalizePrivateKeyInput(raw.trim());
 }catch(e){
  throw reject(e.code||'PRIVATE_KEY_INVALID',e.message||'invalid private key');
 }
 const address=deriveOwnerHex41(hex);
 const key=Buffer.from(hex,'hex');
 return {
  importMode:IMPORT_MODE.PRIVATE_KEY,
  address,
  addressBase58:base58FromHex41(address),
  privateKeyHex:hex,
  digestPrefix:createHash('sha256').update(key).digest('hex').slice(0,12),
  requiresKeystorePassword:false,
  wipe(){
   key.fill(0);
  },
 };
}

/**
 * Verify deriveAddress(P) == expected wallet A.
 * @param {object} recovered from ingestPrivateKeyMaterial
 * @param {string} expectedOwner hex41 or base58
 */
export function verifyPrivateKeyOwner(recovered,expectedOwner){
 if(!recovered?.address)throw reject('PRIVATE_KEY_REQUIRED','recovered material required');
 let expected;
 try{
  expected=hexAddress(expectedOwner);
 }catch{
  throw reject('OWNER_FORMAT','expectedOwner must be hex41 or base58');
 }
 if(recovered.address!==expected){
  throw reject('OWNER_MISMATCH','deriveAddress(P) != Wallet A');
 }
 return {
  match:true,
  address:recovered.address,
  addressBase58:recovered.addressBase58,
  importMode:IMPORT_MODE.PRIVATE_KEY,
 };
}

/**
 * Adapter factory for unified controller injection.
 */
export function createPrivateKeyAdapter(){
 return {
  importMode:IMPORT_MODE.PRIVATE_KEY,
  requiresKeystorePassword:false,
  ingest:ingestPrivateKeyMaterial,
  verifyOwner:verifyPrivateKeyOwner,
 };
}
