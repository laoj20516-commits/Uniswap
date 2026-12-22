import fs from 'node:fs';
import path from 'node:path';
import {createHmac,randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createVault,unlockWithPasskey} from '../local-wallet-vault.mjs';
import {PRF_BYTES,parseVaultEnvelope,wipe} from '../local-wallet-vault-format.mjs';
import {
 AUTH_MODE_PASSWORD_V1,AUTH_MODE_PRF,PASSWORD_CREDENTIAL_ID,PASSWORD_SCRYPT,UNLOCK_TTL_MS,
 unlockWithPassword,wrapKeyFromPassword,mixedPasswordKey,
} from '../password-vault.mjs';
import {base58FromHex41,defaultAcl,pathSafetyProblems} from '../local-wallet-keyfile.mjs';
import {writePrivateFileExclusive} from '../local-wallet-setup-vault.mjs';
import {createOwnerVaultService} from './owner-vault-service.mjs';
import {createVaultOwnerSigner,deriveVaultOwner} from './owner-vault-signer.mjs';
import {createPasswordUnlockSessions} from './owner-password-session.mjs';
import {createUnlockThrottle} from './owner-unlock-throttle.mjs';
import {assertEs256CosePublicKey} from './vault-credential-export.mjs';
import {hexAddress,digest} from './policy.mjs';
import {SigningKey,recoverAddress} from 'ethers';
import {KEY_CUSTODY_TYPE as CUSTODY_TYPE,BACKUP_PAUSE,keyCustodyReport,acquireAuthorizedKey as acquireFromBackup} from './owner-backup-source.mjs';

const require=createRequire(import.meta.url);
const simpleWebAuthn=require('@simplewebauthn/server');
// Frozen decryption path 3 (V3 keystore). The other two paths read TronLink extension storage and are not key sources here.
const {decryptKeystore}=require('../tl-keyring-match-verify.cjs');
const REPO_ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../..');
export const OWNER_KEY_VAULT_FILE='owner-key-vault.json';
export const KEY_CUSTODY_TYPE=CUSTODY_TYPE;
export {keyCustodyReport,BACKUP_PAUSE as PAUSE,AUTH_MODE_PASSWORD_V1,AUTH_MODE_PRF,UNLOCK_TTL_MS};
const reject=(code,message)=>Object.assign(Error(message),{code});
const b64url=bytes=>Buffer.from(bytes).toString('base64url');
const B64URL=/^[A-Za-z0-9_-]+$/;

/** The server's own vault key (32 random bytes, base64url) in a private file outside the repository. */
export function loadServerVaultKey(file,{acl=defaultAcl(),repoRoot=REPO_ROOT,create=false}={}){
 if(typeof file!=='string'||!path.isAbsolute(file))throw reject('SERVER_KEY_PATH','Server vault key file must be an absolute path');
 const problems=pathSafetyProblems(file,{repoRoot});
 if(problems.length)throw reject(problems[0].code,'Server vault key file location is unsafe');
 if(!fs.existsSync(file)){
  if(!create)throw reject('SERVER_KEY_MISSING','Server vault key file not found');
  writePrivateFileExclusive({dir:path.dirname(file),fileName:path.basename(file),text:b64url(randomBytes(32))+'\n',acl,repoRoot});
 }
 if(acl.inspect(file).problems.length)throw reject('SERVER_KEY_ACL','Server vault key file is not private to this account');
 const key=Buffer.from(fs.readFileSync(file,'utf8').trim(),'base64url');
 if(key.length!==32)throw reject('SERVER_KEY_INVALID','Server vault key file does not hold a 32-byte key');
 return key;
}

// Both secrets are needed to unwrap: password IKM (or PRF) alone, or the server key alone, yields nothing usable.
function mixedKey(serverKey,purpose,vaultId,credentialId,input){
 return new Uint8Array(createHmac('sha256',serverKey).update(`SyncNode V2.5 Owner KeyVault v1\n${purpose}\n${vaultId}\n${credentialId}\n`).update(input).digest());
}
function privateKeyOf(value){
 const hex=typeof value==='string'?value.trim().replace(/^0x/i,''):'';
 if(!/^[0-9a-fA-F]{64}$/.test(hex))throw reject('KEY_IMPORT_INVALID','The provided key is not a 64-hex-digit private key');
 let owner;
 try{owner=deriveVaultOwner(hex.toLowerCase());}catch{throw reject('KEY_IMPORT_INVALID','The provided key is not a valid secp256k1 private key');}
 return {privateKeyHex:hex.toLowerCase(),owner};
}
function challengeOf(response){
 try{return JSON.parse(Buffer.from(String(response?.response?.clientDataJSON),'base64url').toString('utf8')).challenge;}catch{return null;}
}
function authModeOf(record){
 if(record?.authMode===AUTH_MODE_PASSWORD_V1)return AUTH_MODE_PASSWORD_V1;
 if(record?.authMode===AUTH_MODE_PRF)return AUTH_MODE_PRF;
 // Legacy records without authMode were sealed with Passkey/PRF.
 if(record?.credential?.credentialId===PASSWORD_CREDENTIAL_ID&&record?.passwordKdf)return AUTH_MODE_PASSWORD_V1;
 return AUTH_MODE_PRF;
}

/**
 * Owner KeyVault — R5.35 Password Unlock + DeviceApproval + Timed Unlock Session.
 * Empty vault: R5.33-A explicit migration seals under PASSWORD_V1 (V3 password from Windows DROP + serverKey).
 * Passkey/PRF is no longer required for InitializeOnly or authorize. Old PRF vaults report REWRAP_REQUIRED.
 */
export function createOwnerKeyVault({dir,serverKey,rpId,origin,rpName='SyncNode V2.5',now=Date.now,counterStore=null,webauthn=simpleWebAuthn,
 acl=defaultAcl(),repoRoot=REPO_ROOT,challengeTtlMs=300000,maxPending=20,unlock=unlockWithPasskey,keySource=null,decrypt=decryptKeystore,explicitMigration=false,
 unlockSessions=null,unlockTtlMs=UNLOCK_TTL_MS}){
 if(!(serverKey instanceof Uint8Array)||serverKey.length!==32)throw Error('Owner KeyVault requires the 32-byte server key');
 if(typeof dir!=='string'||!path.isAbsolute(dir))throw Error('Owner KeyVault directory must be an absolute path');
 const host=new URL(origin).hostname;
 if(host!==rpId&&!host.endsWith('.'+rpId))throw Error('Owner KeyVault rpId does not serve this origin');
 const file=path.join(dir,OWNER_KEY_VAULT_FILE),imports=new Map();
 const sessions=unlockSessions??createPasswordUnlockSessions({ttlMs:unlockTtlMs,now});
 const unlockThrottle=createUnlockThrottle({now});
 let current=null,importing=false;

 const serviceOf=record=>{
  const envelope=parseVaultEnvelope(JSON.stringify(record.envelope)),trusted={vaultId:record.vaultId,rpId:record.rpId,credentialId:record.credential.credentialId};
  const signer=createVaultOwnerSigner({envelope,trusted,unlock});
  const mode=authModeOf(record);
  if(mode===AUTH_MODE_PASSWORD_V1){
   return {signer,service:null,authMode:mode};
  }
  return {signer,authMode:mode,service:createOwnerVaultService({envelope,trusted,owner:record.owner,origin,now,counterStore,webauthn,challengeTtlMs,signer,
   credential:{publicKey:new Uint8Array(Buffer.from(record.credential.publicKey,'base64url')),counter:record.credential.counter,transports:record.credential.transports},
   prfKey:prf=>mixedKey(serverKey,'PRF',trusted.vaultId,trusted.credentialId,prf)})};
 };
 function readRecord({allowPending=false}={}){
  if(acl.inspect(file).problems.length)throw reject('KEY_VAULT_ACL','Owner KeyVault file is not private to this account');
  let record;
  try{record=JSON.parse(fs.readFileSync(file,'utf8'));}catch{throw reject('KEY_VAULT_INVALID','Owner KeyVault file is not valid JSON');}
  const c=record?.credential,mode=authModeOf(record);
  if(record?.version!==1||record.rpId!==rpId||typeof record.vaultId!=='string'||!c||typeof c.credentialId!=='string')
   throw reject('KEY_VAULT_INVALID','Owner KeyVault record is malformed or bound to another rpId');
  if(mode===AUTH_MODE_PASSWORD_V1){
   if(c.credentialId!==PASSWORD_CREDENTIAL_ID||!record.passwordKdf||typeof record.passwordKdf.salt!=='string')
    throw reject('KEY_VAULT_INVALID','PASSWORD_V1 vault requires passwordKdf metadata');
  }else{
   if(typeof c.publicKey!=='string'||!B64URL.test(c.publicKey)||!Number.isSafeInteger(c.counter)||!Array.isArray(c.transports))
    throw reject('KEY_VAULT_INVALID','Owner KeyVault record is malformed or bound to another rpId');
   assertEs256CosePublicKey(new Uint8Array(Buffer.from(c.publicKey,'base64url')));
  }
  record.owner=hexAddress(record.owner);
  record.authMode=mode;
  if(record.migration&&record.migration.status!=='COMPLETE'&&!allowPending)throw reject('KEY_VAULT_PENDING','Incomplete migration requires reconciliation; no signing is enabled');
  return {record,...serviceOf(record)};
 }
 if(fs.existsSync(file))current=readRecord();
 const held=()=>{if(!current)throw reject('KEY_VAULT_EMPTY','Owner KeyVault holds no key; migrate it in a unified authorization first');return current;};
 const requirePasswordVault=()=>{
  const v=held();
  if(authModeOf(v.record)!==AUTH_MODE_PASSWORD_V1)throw reject('REWRAP_REQUIRED','Legacy PRF vault cannot unlock under R5.35; re-run InitializeOnly with PASSWORD_V1');
  return v;
 };

 function pendingFor(id,stage,response){
  const p=imports.get(id);imports.delete(id);
  if(!p||p.stage!==stage||p.expiresAt<=now()||challengeOf(response)!==p.challenge)throw reject('OWNER_VAULT_CHALLENGE_REJECTED','Key import challenge missing, expired, consumed or bound to another step');
  return p;
 }

 function publicStatus(){
  const mode=current?authModeOf(current.record):null;
  const unlock=sessions.status(current?.record.owner??null);
  return {
   configured:Boolean(current),explicitMigration,owner:current?.record.owner??null,rpId,
   credentialId:current?.record.credential.credentialId??null,vaultId:current?.record.vaultId??null,
   authMode:mode,passkeyRequired:false,
   rewrapRequired:mode===AUTH_MODE_PRF,
   ownerUnlock:current?unlock:{mode:'PASSWORD_SESSION',ttlMs:sessions.ttlMs,unlocked:false,expiresAt:null},
  };
 }

 return {
  acquisitionStatus:()=>keyCustodyReport(keySource,{acl,repoRoot}),
  status:publicStatus,
  unlockSessions:sessions,
  cancelMigration:id=>imports.delete(id),

  /** R5.35 InitializeOnly: seal under PASSWORD_V1 using the DROP password (never Passkey/PRF). */
  async initializeMigrationWithPassword(password,context,challenge,beforeUnlock,buildEnvelope){
   if(!explicitMigration||importing||current)throw reject('MIGRATION_UNAVAILABLE','Separate migration unavailable');
   if(typeof password!=='string'||!password)throw reject('MIGRATION_PASSWORD','V3 Keystore password required for PASSWORD_V1 seal');
   importing=true;let wrapKey=null,recovery=null,recoveryKey=null,prfInput=null,wrote=false,committed=false;
   try{
    if(challenge.purpose!=='SyncNode.V25.OwnerKeyMigration.InitializeOnly'||challenge.ownerAddress!==context.ownerAddress||challenge.migrationId!==context.id||challenge.origin!==origin||challenge.expiresAt!==context.expiresAt)throw Error('Migration binding rejected');
    await beforeUnlock();
    const vaultId=`vault-${randomBytes(8).toString('hex')}`,credentialId=PASSWORD_CREDENTIAL_ID;
    const passwordKdf={salt:b64url(randomBytes(16)),N:PASSWORD_SCRYPT.N,r:PASSWORD_SCRYPT.r,p:PASSWORD_SCRYPT.p,dkLen:PASSWORD_SCRYPT.dkLen};
    wrapKey=wrapKeyFromPassword({password,serverKey,vaultId,passwordKdf,mixedKey:mixedPasswordKey});
    recovery=randomBytes(32);recoveryKey=mixedKey(serverKey,'RECOVERY',vaultId,credentialId,recovery);
    prfInput=randomBytes(PRF_BYTES);
    const envelope=await buildEnvelope({vaultId,credentialId,rpId,prfInput:b64url(prfInput),prfKey:b64url(wrapKey),recoveryKey:b64url(recoveryKey)});
    await beforeUnlock();
    const record={version:1,authMode:AUTH_MODE_PASSWORD_V1,passwordKdf,owner:context.ownerAddress,vaultId,rpId,
     credential:{credentialId,publicKey:'',counter:0,transports:[]},envelope,createdAt:now(),
     migration:{id:context.id,planHash:context.authorizationPlanHash,backupHash:context.backupHash,purpose:challenge.purpose,status:'PENDING'}};
    writePrivateFileExclusive({dir,fileName:OWNER_KEY_VAULT_FILE,text:JSON.stringify(record,null,2)+'\n',acl,repoRoot});wrote=true;
    const loaded=readRecord({allowPending:true});
    const readback={...challenge,nonce:b64url(randomBytes(32)),phase:'PERSISTED_VAULT_READBACK'};
    const recovered=unlock(loaded.record.envelope,wrapKey,{trusted:{vaultId,rpId,credentialId},deriveOwner:deriveVaultOwner,expectedOwner:{hex41:context.ownerAddress}});
    const signature=new SigningKey('0x'+recovered.privateKeyHex).sign('0x'+digest(readback)).serialized;
    if('41'+recoverAddress('0x'+digest(readback),signature).slice(2).toLowerCase()!==context.ownerAddress)throw Error('Migration readback proof rejected');
    await beforeUnlock();
    loaded.record.migration.status='COMPLETE';fs.writeFileSync(file,JSON.stringify(loaded.record,null,2)+'\n');
    current=readRecord();committed=true;
    // Do not leave an implicit unlock session after InitializeOnly — require explicit password/unlock.
    return {initialized:true,owner:context.ownerAddress,vaultId,authMode:AUTH_MODE_PASSWORD_V1,addressVerified:true,challengeVerified:true,readbackVerified:true,transactionSigned:false};
   }finally{
    try{if(wrote&&!committed)fs.unlinkSync(file);}finally{
     for(const b of [wrapKey,recovery,recoveryKey,prfInput])if(b)wipe(b);
     importing=false;
    }
   }
  },

  /** @deprecated R5.35 — Passkey migration path removed; use initializeMigrationWithPassword. */
  async initializeMigration(){throw reject('PASSKEY_DEPRECATED','R5.35 requires PASSWORD_V1 InitializeOnly; Passkey/PRF migration is disabled');},

  async unlockPassword(password,{sessionChallenge=null}={}){
   const v=requirePasswordVault();
   let unlocked=null;
   try{
    unlocked=await unlockThrottle.run(()=>unlockWithPassword({
     envelope:v.record.envelope,password,serverKey,vaultId:v.record.vaultId,passwordKdf:v.record.passwordKdf,
     trusted:{vaultId:v.record.vaultId,rpId:v.record.rpId,credentialId:v.record.credential.credentialId},
     deriveOwner:deriveVaultOwner,expectedOwner:{hex41:v.record.owner},mixedKey:mixedPasswordKey,
    }));
    if(unlocked.owner.hex41!==v.record.owner)throw reject('UNLOCK_OWNER_MISMATCH','Unlocked owner mismatch');
    const session=sessions.create({owner:v.record.owner,vaultId:v.record.vaultId,wrapKey:unlocked.wrapKey});
    unlocked.wrapKey=null;
    let signature=null;
    if(sessionChallenge?.message){
     signature=await v.signer.signSessionMessage(sessionChallenge.message,{origin,owner:v.record.owner},
      // Re-derive briefly for the one signature using a session take — use unlock again for wrap key from session
      sessions.require(session.unlockToken,{owner:v.record.owner}).wrapKey);
    }
    return {unlockToken:session.unlockToken,expiresAt:session.expiresAt,ttlMs:session.ttlMs,owner:v.record.owner,signature,challengeId:sessionChallenge?.id??null};
   }finally{
    if(unlocked?.wrapKey)wipe(unlocked.wrapKey);
    if(typeof password==='string'){/* caller must wipe request body */}
   }
  },

  lockPassword(token){return sessions.lock(token);},
  lockPasswordOwner(owner){return sessions.lockOwner(hexAddress(owner));},
  unlockStatus(owner=null){return sessions.status(owner?hexAddress(owner):current?.record.owner??null);},

  requireUnlock(token,{owner=null}={}){
   const v=requirePasswordVault();
   return sessions.require(token,{owner:owner??v.record.owner,vaultId:v.record.vaultId});
  },

  /** R557-05b: sign a wallet-session template message under an active unlock (integrity probe). */
  async signIntegrityChallenge(unlockToken,message){
   const v=requirePasswordVault();
   const s=sessions.require(unlockToken,{owner:v.record.owner,vaultId:v.record.vaultId});
   return v.signer.signSessionMessage(message,{origin,owner:v.record.owner},s.wrapKey);
  },

  async unifiedWithUnlock(unlockToken,context,plan,message,beforeUnlock){
   const v=requirePasswordVault();
   const s=sessions.require(unlockToken,{owner:v.record.owner,vaultId:v.record.vaultId});
   await beforeUnlock();
   return v.signer.signUnified(plan,message,{origin,owner:v.record.owner},s.wrapKey);
  },

  async authorizeWithUnlock(unlockToken,workflowId,plan){
   const v=requirePasswordVault();
   const s=sessions.require(unlockToken,{owner:v.record.owner,vaultId:v.record.vaultId});
   if(hexAddress(plan.walletAddress)!==v.record.owner)throw reject('OWNER_VAULT_OWNER_MISMATCH','Owner vault does not hold this plan\'s wallet');
   const signed=await v.signer.authorizeOwnerUpdate(plan,s.wrapKey);
   return {
    ...signed,
    workflowId:workflowId??null,
    authMode:AUTH_MODE_PASSWORD_V1,
    unlockBound:true,
    signEngine:v.signer.engine||'tronlink-core',
    signPort:v.signer.signPort||v.signer.engine||'tronlink-core',
    channel:'OWNER_KEYVAULT_SIGNPORT',
   };
  },

  async revokeWithUnlock(owner,unlockToken){
   const v=held();if(hexAddress(owner)!==v.record.owner)throw reject('OWNER_VAULT_OWNER_MISMATCH','Owner KeyVault does not hold this wallet');
   if(authModeOf(v.record)===AUTH_MODE_PASSWORD_V1){
    sessions.require(unlockToken,{owner:v.record.owner,vaultId:v.record.vaultId});
   }else{
    throw reject('REWRAP_REQUIRED','Legacy PRF vault cannot be revoked via password unlock');
   }
   if(current!==v)throw reject('KEY_VAULT_EMPTY','Owner KeyVault changed during revocation');
   const revokedAt=now(),{record}=v;
   sessions.lockOwner(record.owner);
   writePrivateFileExclusive({dir,fileName:`owner-key-vault-revoked-${record.vaultId}.json`,acl,repoRoot,
    text:JSON.stringify({version:1,owner:record.owner,vaultId:record.vaultId,rpId:record.rpId,credentialId:record.credential.credentialId,authMode:authModeOf(record),createdAt:record.createdAt,revokedAt},null,2)+'\n'});
   current=null;
   fs.writeFileSync(file,Buffer.alloc(fs.statSync(file).size));fs.unlinkSync(file);
   return {revoked:true,owner:base58FromHex41(record.owner),vaultId:record.vaultId,revokedAt};
  },

  // --- Legacy Passkey surface (deprecated under R5.35; kept for type detection / clear errors) ---
  unifiedOptions:(...args)=>{const v=held();if(authModeOf(v.record)===AUTH_MODE_PASSWORD_V1)throw reject('PASSKEY_DEPRECATED','R5.35 uses unlockToken; WebAuthn options are not issued');return v.service.unifiedOptions(...args);},
  unified:(...args)=>{const v=held();if(authModeOf(v.record)===AUTH_MODE_PASSWORD_V1)throw reject('PASSKEY_DEPRECATED','R5.35 authorize requires unlockToken');return v.service.unified(...args);},
  sessionOptions:(...args)=>{const v=held();if(authModeOf(v.record)===AUTH_MODE_PASSWORD_V1)throw reject('PASSKEY_DEPRECATED','Use POST /api/owner-vault/password/unlock');return v.service.sessionOptions(...args);},
  signSession:(...args)=>{const v=held();if(authModeOf(v.record)===AUTH_MODE_PASSWORD_V1)throw reject('PASSKEY_DEPRECATED','Use POST /api/owner-vault/password/unlock');return v.service.signSession(...args);},
  authorizeOptions:(...args)=>{const v=held();if(authModeOf(v.record)===AUTH_MODE_PASSWORD_V1)throw reject('PASSKEY_DEPRECATED','R5.35 uses unlockToken');return v.service.authorizeOptions(...args);},
  authorize:(...args)=>{const v=held();if(authModeOf(v.record)===AUTH_MODE_PASSWORD_V1)throw reject('PASSKEY_DEPRECATED','R5.35 authorize requires unlockToken');return v.service.authorize(...args);},
  custodyOptions:(...args)=>held().service?.custodyOptions(...args),
  sealCustody:(...args)=>held().service?.sealCustody(...args),
  async signCustody(plan,sealed,binding,protection,beforeUnlock){
   const v=held();
   if(v.record.vaultId!==binding.vaultId||v.record.owner!==binding.owner)throw Error('Custody vault changed or revoked');
   let key;
   try{
    await beforeUnlock();key=await protection.unprotect(sealed,binding);
    if(!(key instanceof Uint8Array)||key.length!==32)throw Error('Custody protection returned invalid key');
    await beforeUnlock();
    return await v.signer.authorizeOwnerUpdate(plan,key);
   }finally{if(key)wipe(key);}
  },

  async importRegistrationOptions(){throw reject('PASSKEY_DEPRECATED','R5.35 InitializeOnly does not register a Passkey');},
  async importRegister(){throw reject('PASSKEY_DEPRECATED','R5.35 InitializeOnly does not register a Passkey');},

  async importAndSign(response,context,plan,message,beforeUnlock,keyImport){
   if(explicitMigration)throw reject('SEPARATE_MIGRATION_REQUIRED','Initialize the KeyVault separately before confirming the complete authorization plan');
   throw reject('PASSKEY_DEPRECATED','Inline Passkey key import is disabled under R5.35; use explicit PASSWORD_V1 migration');
  },

  revokeOptions(owner){
   const v=held();if(hexAddress(owner)!==v.record.owner)throw reject('OWNER_VAULT_OWNER_MISMATCH','Owner KeyVault does not hold this wallet');
   if(authModeOf(v.record)===AUTH_MODE_PASSWORD_V1)return {authMode:AUTH_MODE_PASSWORD_V1,unlockRequired:true};
   return v.service.revokeOptions();
  },
  async revoke(owner,responseOrToken){
   const v=held();if(hexAddress(owner)!==v.record.owner)throw reject('OWNER_VAULT_OWNER_MISMATCH','Owner KeyVault does not hold this wallet');
   if(authModeOf(v.record)===AUTH_MODE_PASSWORD_V1){
    const token=typeof responseOrToken==='string'?responseOrToken:responseOrToken?.unlockToken;
    return this.revokeWithUnlock(owner,token);
   }
   await v.service.confirmRevocation(responseOrToken);
   if(current!==v)throw reject('KEY_VAULT_EMPTY','Owner KeyVault changed during revocation');
   const revokedAt=now(),{record}=v;
   writePrivateFileExclusive({dir,fileName:`owner-key-vault-revoked-${record.vaultId}.json`,acl,repoRoot,
    text:JSON.stringify({version:1,owner:record.owner,vaultId:record.vaultId,rpId:record.rpId,credentialId:record.credential.credentialId,createdAt:record.createdAt,revokedAt},null,2)+'\n'});
   current=null;
   fs.writeFileSync(file,Buffer.alloc(fs.statSync(file).size));fs.unlinkSync(file);
   return {revoked:true,owner:base58FromHex41(record.owner),vaultId:record.vaultId,revokedAt};
  },
 };
}
