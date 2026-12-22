// R5.35 PASSWORD_V1 KeyVault wrap: scrypt(password) IKM mixed with the server key.
// Plaintext password must never be written into the envelope, logs, or session JSON.
import {createHmac,randomBytes,scryptSync} from 'node:crypto';
import {createVault,unlockWithPasskey} from './local-wallet-vault.mjs';
import {PRF_BYTES,VaultError,wipe} from './local-wallet-vault-format.mjs';

export const AUTH_MODE_PASSWORD_V1='PASSWORD_V1';
export const AUTH_MODE_PRF='PRF';
export const PASSWORD_CREDENTIAL_ID='password-v1';
/** Within V3/scrypt inspect bounds (N≤262144, r≤8, p≤4); unlock UX-friendly. */
export const PASSWORD_SCRYPT=Object.freeze({N:16384,r:8,p:1,dkLen:32});
export const UNLOCK_TTL_MS=15*60*1000;
export const SCRYPT_MAXMEM_BYTES=512*1024*1024;

const b64url=bytes=>Buffer.from(bytes).toString('base64url');

/** Dual-factor wrap key: password IKM alone or serverKey alone cannot unwrap. */
export function mixedPasswordKey(serverKey,purpose,vaultId,saltOrCredentialId,input){
 if(!(serverKey instanceof Uint8Array)||serverKey.length!==32)throw new VaultError('BAD_INPUT','server key must be 32 bytes');
 if(!(input instanceof Uint8Array)||input.length!==32)throw new VaultError('BAD_INPUT','password IKM must be 32 bytes');
 return new Uint8Array(createHmac('sha256',serverKey).update(`SyncNode V2.5 Owner KeyVault v1\n${purpose}\n${vaultId}\n${saltOrCredentialId}\n`).update(input).digest());
}

export function derivePasswordIkm(password,salt,{N=PASSWORD_SCRYPT.N,r=PASSWORD_SCRYPT.r,p=PASSWORD_SCRYPT.p,dkLen=PASSWORD_SCRYPT.dkLen}={}){
 if(typeof password!=='string'||!password||password.length>1024)throw new VaultError('BAD_INPUT','password required');
 if(!(salt instanceof Uint8Array)||salt.length<8||salt.length>64)throw new VaultError('BAD_INPUT','password salt invalid');
 if(!Number.isSafeInteger(N)||N<1024||N>262144||(N&(N-1))!==0)throw new VaultError('BAD_INPUT','scrypt N out of bounds');
 if(!Number.isSafeInteger(r)||r<1||r>8||!Number.isSafeInteger(p)||p<1||p>4)throw new VaultError('BAD_INPUT','scrypt r/p out of bounds');
 return new Uint8Array(scryptSync(password,Buffer.from(salt),dkLen,{N,r,p,maxmem:SCRYPT_MAXMEM_BYTES}));
}

/**
 * Seal P under PASSWORD_V1. Returns envelope + public passwordKdf metadata (salt, N/r/p).
 * Never embeds the password string in the envelope.
 */
export function createVaultWithPassword({privateKeyHex,password,serverKey,vaultId,rpId,deriveOwner,expectedOwner,mixedKey=mixedPasswordKey}){
 if(typeof password!=='string'||!password)throw new VaultError('BAD_INPUT','password required');
 const salt=randomBytes(16);let ikm=null,wrapKey=null,recovery=null,recoveryKey=null,prfInput=null;
 try{
  ikm=derivePasswordIkm(password,salt);
  const saltB64=b64url(salt);
  wrapKey=mixedKey(serverKey,'PASSWORD',vaultId,saltB64,ikm);
  recovery=randomBytes(32);
  recoveryKey=mixedKey(serverKey,'RECOVERY',vaultId,PASSWORD_CREDENTIAL_ID,recovery);
  prfInput=randomBytes(PRF_BYTES);
  const envelope=createVault({privateKeyHex,prfInput,prfOutput:wrapKey,recoveryKey,vaultId,rpId,credentialId:PASSWORD_CREDENTIAL_ID,deriveOwner,expectedOwner});
  return {
   envelope,
   authMode:AUTH_MODE_PASSWORD_V1,
   passwordKdf:{salt:saltB64,N:PASSWORD_SCRYPT.N,r:PASSWORD_SCRYPT.r,p:PASSWORD_SCRYPT.p,dkLen:PASSWORD_SCRYPT.dkLen},
   credentialId:PASSWORD_CREDENTIAL_ID,
   wrapKey:new Uint8Array(wrapKey),
  };
 }finally{
  wipe(ikm,wrapKey,recovery,recoveryKey,prfInput,salt);
 }
}

/**
 * Unlock PASSWORD_V1 vault. Returns { privateKeyHex, owner, wrapKey }.
 * Caller owns wrapKey and must wipe it (or hand it to an unlock session that wipes on lock/expiry).
 */
export function unlockWithPassword({envelope,password,serverKey,vaultId,passwordKdf,trusted,deriveOwner,expectedOwner,mixedKey=mixedPasswordKey}){
 if(!passwordKdf||typeof passwordKdf.salt!=='string')throw new VaultError('BAD_INPUT','passwordKdf.salt required');
 let salt=null,ikm=null,wrapKey=null;
 try{
  salt=Buffer.from(passwordKdf.salt,'base64url');
  if(salt.length<8)throw new VaultError('BAD_INPUT','password salt invalid');
  ikm=derivePasswordIkm(password,salt,passwordKdf);
  wrapKey=mixedKey(serverKey,'PASSWORD',vaultId,passwordKdf.salt,ikm);
  const unlocked=unlockWithPasskey(envelope,wrapKey,{trusted,deriveOwner,expectedOwner});
  return {privateKeyHex:unlocked.privateKeyHex,owner:unlocked.owner,wrapKey:new Uint8Array(wrapKey)};
 }finally{
  wipe(ikm,wrapKey,salt instanceof Uint8Array?salt:null);
 }
}

/** Build wrapKey for an already-known password (migration parent before worker seal). */
export function wrapKeyFromPassword({password,serverKey,vaultId,passwordKdf,mixedKey=mixedPasswordKey}){
 let salt=null,ikm=null;
 try{
  salt=Buffer.from(passwordKdf.salt,'base64url');
  ikm=derivePasswordIkm(password,salt,passwordKdf);
  return mixedKey(serverKey,'PASSWORD',vaultId,passwordKdf.salt,ikm);
 }finally{wipe(ikm,salt instanceof Uint8Array?salt:null);}
}
