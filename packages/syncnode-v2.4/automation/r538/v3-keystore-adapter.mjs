/**
 * R5.38 V3 Keystore Adapter — compatibility path (Keystore password required).
 * TronLink official export → V3 JSON → ECDH → Windows KDF/MAC → deriveAddress(P) == Wallet A.
 * Uses frozen path-3 decrypt (migration-v3) — same as R5.35 / R5.37.
 */
import {createHash} from 'node:crypto';
import {decrypt as decryptV3,inspect} from '../../../sync-node-tron/scripts/unified-workflow/migration-v3.mjs';
import {base58FromHex41} from '../../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {hexAddress} from '../../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {IMPORT_MODE} from './migration-state-machine.mjs';

const reject=(code,message)=>Object.assign(Error(message),{code});

/**
 * Structural inspect only (no password). Safe for pre-deposit validation.
 * @param {string|Buffer} keystoreUtf8
 */
export function inspectV3Keystore(keystoreUtf8){
 const text=typeof keystoreUtf8==='string'?keystoreUtf8:Buffer.from(keystoreUtf8).toString('utf8');
 const k=inspect(text);
 const digestSha256=createHash('sha256').update(text,'utf8').digest('hex');
 return {
  importMode:IMPORT_MODE.V3_KEYSTORE,
  version:k.version,
  digestSha256,
  digestPrefix:digestSha256.slice(0,12),
  requiresKeystorePassword:true,
 };
}

/**
 * Decrypt V3 with password; MAC verified inside frozen path 3.
 * Caller must wipe via wipe().
 * @param {string|Buffer} keystoreUtf8
 * @param {string} password
 */
export function ingestV3Keystore(keystoreUtf8,password){
 if(typeof password!=='string'||!password){
  throw reject('KEYSTORE_PASSWORD_REQUIRED','V3 path requires Keystore password');
 }
 const text=typeof keystoreUtf8==='string'?keystoreUtf8:Buffer.from(keystoreUtf8).toString('utf8');
 const result=decryptV3(text,password);
 const digestSha256=createHash('sha256').update(text,'utf8').digest('hex');
 return {
  importMode:IMPORT_MODE.V3_KEYSTORE,
  address:result.address,
  addressBase58:base58FromHex41(result.address),
  addressDeclared:result.addressDeclared,
  privateKeyHex:result.key.toString('hex'),
  macVerified:true,
  digestSha256,
  digestPrefix:digestSha256.slice(0,12),
  requiresKeystorePassword:true,
  wipe(){result.key.fill(0);},
 };
}

/**
 * @param {object} recovered from ingestV3Keystore
 * @param {string} expectedOwner
 */
export function verifyV3Owner(recovered,expectedOwner){
 if(!recovered?.address||recovered.macVerified!==true){
  throw reject('V3_REQUIRED','mac-verified V3 material required');
 }
 let expected;
 try{
  expected=hexAddress(expectedOwner);
 }catch{
  throw reject('OWNER_FORMAT','expectedOwner must be hex41 or base58');
 }
 if(recovered.address!==expected){
  throw reject('OWNER_MISMATCH','deriveAddress(P) != Wallet A');
 }
 if(recovered.addressDeclared!=null&&recovered.addressDeclared!==expected){
  throw reject('OWNER_MISMATCH','declared address mismatch');
 }
 return {
  match:true,
  address:recovered.address,
  addressBase58:recovered.addressBase58,
  importMode:IMPORT_MODE.V3_KEYSTORE,
  macVerified:true,
 };
}

export function createV3KeystoreAdapter(){
 return {
  importMode:IMPORT_MODE.V3_KEYSTORE,
  requiresKeystorePassword:true,
  inspect:inspectV3Keystore,
  ingest:ingestV3Keystore,
  verifyOwner:verifyV3Owner,
 };
}
