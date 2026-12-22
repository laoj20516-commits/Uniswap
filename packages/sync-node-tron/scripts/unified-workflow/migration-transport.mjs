import {generateKeyPairSync,createPublicKey,createPrivateKey,diffieHellman,hkdfSync,createDecipheriv,createCipheriv,randomBytes} from 'node:crypto';
import {canonical,onlyKeys} from './policy.mjs';
import {drainAuthenticatedDecipher} from '../local-wallet-vault.mjs';

// P-256 ECDH is supported by WebCrypto / CryptoKit on iPhone HTTPS; public keys are SPKI DER/base64url.
export const TRANSPORT_INFO='SyncNode.V25.OwnerMigration.Transport.v1';
export const DEPOSIT_TRANSPORT_INFO='SyncNode.V25.OwnerBackup.Deposit.v1';
/** PWA → Windows password-only ECDH (V3 already on Windows stash). Distinct HKDF info from full deposit. */
export const PASSWORD_ONLY_TRANSPORT_INFO='SyncNode.V25.OwnerBackup.PasswordOnly.v1';
export const PASSWORD_ONLY_TYPE='PASSWORD_ONLY';
/** R5.38 private-key direct deposit ECDH. Distinct HKDF info from V3 full deposit / password-only. */
export const PRIVATE_KEY_DEPOSIT_TRANSPORT_INFO='SyncNode.V25.OwnerBackup.PrivateKey.v1';
export const PRIVATE_KEY_DEPOSIT_TYPE='PRIVATE_KEY';
export function migrationKeyPair(){
 const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
 return {publicKey:publicKey.export({format:'der',type:'spki'}).toString('base64url'),privateKey:privateKey.export({format:'der',type:'pkcs8'}).toString('base64url')};
}
function decryptEnvelope(privateKey,session,upload,info){
 onlyKeys(upload,['publicKey','iv','ciphertext']);
 if(typeof upload?.publicKey!=='string'||upload.publicKey.length>256||typeof upload.ciphertext!=='string'||upload.ciphertext.length>180000||! /^[A-Za-z0-9_-]+$/.test(upload.ciphertext)||! /^[A-Za-z0-9_-]{16}$/.test(upload.iv??''))throw Error('MIGRATION_ENVELOPE');
 const peer=createPublicKey({key:Buffer.from(upload.publicKey,'base64url'),format:'der',type:'spki'});
 if(peer.asymmetricKeyType!=='ec'||peer.asymmetricKeyDetails.namedCurve!=='prime256v1')throw Error('MIGRATION_PEER');
 const secret=diffieHellman({privateKey:createPrivateKey({key:Buffer.from(privateKey,'base64url'),format:'der',type:'pkcs8'}),publicKey:peer});let key;
 try{
  key=Buffer.from(hkdfSync('sha256',secret,Buffer.from(session.nonce,'base64url'),Buffer.from(info),32));
  const body=Buffer.from(upload.ciphertext,'base64url');if(body.length<17||body.length>131072)throw Error('MIGRATION_SIZE');
  const d=createDecipheriv('aes-256-gcm',key,Buffer.from(upload.iv,'base64url'));d.setAAD(Buffer.from(canonical(session)));d.setAuthTag(body.subarray(-16));
  return drainAuthenticatedDecipher(d,body.subarray(0,-16));
 }finally{secret.fill(0);key?.fill(0);}
}
export function decryptMigrationPayload(privateKey,session,upload){return decryptEnvelope(privateKey,session,upload,TRANSPORT_INFO);}
export function decryptDepositPayload(privateKey,session,upload){return decryptEnvelope(privateKey,session,upload,DEPOSIT_TRANSPORT_INFO);}
export function decryptPasswordOnlyPayload(privateKey,session,upload){return decryptEnvelope(privateKey,session,upload,PASSWORD_ONLY_TRANSPORT_INFO);}
export function decryptPrivateKeyDepositPayload(privateKey,session,upload){return decryptEnvelope(privateKey,session,upload,PRIVATE_KEY_DEPOSIT_TRANSPORT_INFO);}
function encryptEnvelope(serverPublicKey,session,info,plainObj){
 const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
 const peer=createPublicKey({key:Buffer.from(serverPublicKey,'base64url'),format:'der',type:'spki'});
 const secret=diffieHellman({privateKey,publicKey:peer});let key,plain;
 try{
  key=Buffer.from(hkdfSync('sha256',secret,Buffer.from(session.nonce,'base64url'),Buffer.from(info),32));
  plain=Buffer.from(JSON.stringify(plainObj),'utf8');
  const iv=randomBytes(12);const c=createCipheriv('aes-256-gcm',key,iv);c.setAAD(Buffer.from(canonical(session)));
  const body=Buffer.concat([c.update(plain),c.final(),c.getAuthTag()]);
  return {publicKey:publicKey.export({format:'der',type:'spki'}).toString('base64url'),iv:iv.toString('base64url'),ciphertext:body.toString('base64url')};
 }finally{secret.fill(0);key?.fill(0);plain?.fill(0);}
}
/** Node-side encrypt for tests and tooling. iOS uses CryptoKit with the same HKDF info and AAD. */
export function encryptDepositPayload(serverPublicKey,session,{keystore,password}){
 if(typeof keystore!=='string'||typeof password!=='string'||!password||Buffer.byteLength(password,'utf8')>1024||Buffer.byteLength(keystore,'utf8')>65536)throw Error('MIGRATION_ENVELOPE');
 return encryptEnvelope(serverPublicKey,session,DEPOSIT_TRANSPORT_INFO,{keystore,password});
}
/**
 * Password-only ECDH (Hybrid Clipboard). Does not include V3 keystore.
 * @param {string} serverPublicKey
 * @param {object} session Deposit session (PWA↔Windows; not Mac clipboard ECDH)
 * @param {{password:string,taskId:string,backupHash:string}} material
 */
export function encryptPasswordOnlyPayload(serverPublicKey,session,{password,taskId,backupHash}){
 if(typeof password!=='string'||!password||Buffer.byteLength(password,'utf8')>1024)throw Error('MIGRATION_ENVELOPE');
 if(typeof taskId!=='string'||!taskId||taskId.length>128)throw Error('MIGRATION_ENVELOPE');
 if(typeof backupHash!=='string'||!/^[0-9a-f]{64}$/i.test(backupHash))throw Error('MIGRATION_ENVELOPE');
 return encryptEnvelope(serverPublicKey,session,PASSWORD_ONLY_TRANSPORT_INFO,{
  type:PASSWORD_ONLY_TYPE,
  password,
  taskId,
  backupHash:backupHash.toLowerCase(),
 });
}
/**
 * R5.38 private-key direct deposit (no Keystore password).
 * backupPassword is auto-generated (256-bit) by PWA/Windows and sealed with the key;
 * Windows stores it via DPAPI — holder never types a backup password.
 * @param {string} serverPublicKey
 * @param {object} session Deposit session
 * @param {{privateKeyHex:string,backupPassword:string,taskId?:string}} material
 */
export function encryptPrivateKeyDepositPayload(serverPublicKey,session,{privateKeyHex,taskId,backupPassword}){
 if(typeof privateKeyHex!=='string'||!/^[0-9a-f]{64}$/.test(privateKeyHex))throw Error('MIGRATION_ENVELOPE');
 if(typeof backupPassword!=='string'||!backupPassword||Buffer.byteLength(backupPassword,'utf8')>1024)throw Error('MIGRATION_ENVELOPE');
 if(taskId!==undefined&&(typeof taskId!=='string'||!taskId||taskId.length>128))throw Error('MIGRATION_ENVELOPE');
 return encryptEnvelope(serverPublicKey,session,PRIVATE_KEY_DEPOSIT_TRANSPORT_INFO,{
  type:PRIVATE_KEY_DEPOSIT_TYPE,
  privateKeyHex,
  backupPassword,
  ...(taskId?{taskId}:{}),
 });
}
