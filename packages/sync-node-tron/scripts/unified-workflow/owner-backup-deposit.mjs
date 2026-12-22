import path from 'node:path';
import {createRequire} from 'node:module';
import {createHash,createPublicKey,randomBytes,randomUUID,verify} from 'node:crypto';
import {digest,hexAddress,onlyKeys} from './policy.mjs';
import {
 migrationKeyPair,
 decryptDepositPayload,
 decryptPrivateKeyDepositPayload,
 PRIVATE_KEY_DEPOSIT_TYPE,
 decryptPasswordOnlyPayload,
 PASSWORD_ONLY_TYPE,
} from './migration-transport.mjs';
import {base58FromHex41,defaultAcl,deriveOwnerHex41} from '../local-wallet-keyfile.mjs';
const {Wallet}=createRequire(import.meta.url)('ethers');
import {BACKUP_INTAKE_IOS_TRONLINK} from './owner-backup-intake.mjs';
import {writeAuthorizedDualFiles} from './owner-backup-writer.mjs';

export const DEPOSIT_PURPOSE='SyncNode.V25.OwnerBackup.Deposit';
export const PASSWORD_DEPOSIT_ACTION='/api/r537/migration/password-deposit';
const reject=(code,message)=>Object.assign(Error(message||code),{code});

/**
 * Entry B — iPhone Safari/TronLink → ECDH deposit.
 * Target Owner is resolved from v24DeviceOwners[deviceId] (exactly one),
 * optionally pinned by expectedOwner when administrators set migrationOwner.
 * No built-in default wallet address.
 */
export function createOwnerBackupDeposit({
 backupFile,passwordFile,expectedOwner=null,deviceRegistry,deviceOwners,acl=defaultAcl(),repoRoot=null,
 dpapi=null,now=Date.now,ttlMs=120000,vaultConfigured=()=>false,
}){
 if(typeof backupFile!=='string'||typeof passwordFile!=='string')throw Error('Deposit requires configured backup and password absolute paths');
 if(path.dirname(backupFile)!==path.dirname(passwordFile))throw Error('Deposit backup and password files must share one drop directory');
 const ownerPin=expectedOwner===null||expectedOwner===undefined?null:hexAddress(expectedOwner);
 const pending=new Map(),nonces=new Map();
 const sweep=setInterval(()=>{const t=now();for(const [id,s]of pending)if(s.expiresAt<=t)pending.delete(id);for(const [n,exp]of nonces)if(exp<=t)nonces.delete(n);},10000);sweep.unref();

 function resolveBoundOwner(deviceId){
  const owners=deviceOwners?.[deviceId];
  if(!Array.isArray(owners)||owners.length===0)throw reject('DEVICE','Device has no Owner binding');
  const normalized=[];
  for(const raw of owners){
   try{normalized.push(hexAddress(raw));}catch{throw reject('DEVICE','Invalid Owner binding');}
  }
  const unique=[...new Set(normalized)];
  if(ownerPin!==null){
   if(!unique.includes(ownerPin))throw reject('DEVICE','Device not bound to configured Owner');
   return ownerPin;
  }
  if(unique.length!==1)throw reject('DEVICE','Exactly one Owner binding required');
  return unique[0];
 }

 function verifyDevice(body,action){
  onlyKeys(body,['deviceId','payload','signature']);
  if(typeof body.deviceId!=='string'||!/^[0-9a-f]{64}$/.test(body.deviceId))throw reject('DEVICE','Unknown device');
  const owner=resolveBoundOwner(body.deviceId);
  const pub=deviceRegistry.publicKeyOf(body.deviceId);
  if(typeof pub!=='string')throw reject('DEVICE','Unknown device');
  const key=createPublicKey({key:Buffer.from(pub,'base64'),format:'der',type:'spki'});
  if(key.asymmetricKeyType!=='ec'||key.asymmetricKeyDetails.namedCurve!=='prime256v1')throw reject('DEVICE','P-256 required');
  if(!verify('sha256',Buffer.from(body.payload,'base64'),key,Buffer.from(body.signature,'base64')))throw reject('DEVICE','Invalid device signature');
  let signed;try{signed=JSON.parse(Buffer.from(body.payload,'base64').toString('utf8'));}catch{throw reject('DEVICE','Invalid device payload');}
  if(signed.deviceId!==body.deviceId||signed.action!==action||!Number.isSafeInteger(signed.timestamp)||Math.abs(now()-signed.timestamp)>60000||typeof signed.nonce!=='string'||signed.nonce.length<16||signed.nonce.length>128)throw reject('DEVICE','Invalid signed envelope');
  const nk=body.deviceId+':'+signed.nonce;if(nonces.has(nk))throw reject('REPLAY','Replayed deposit request');
  nonces.set(nk,now()+120000);
  return {deviceId:body.deviceId,signed,owner};
 }

 return {
  close(){clearInterval(sweep);pending.clear();nonces.clear();},
  /** Device-authenticated Owner lookup for Safari PWA (no hardcoded client address). */
  target(body){
   const {owner}=verifyDevice(body,'/api/owner-backup/target');
   return {
    ownerHex41:owner,
    ownerBase58:base58FromHex41(owner),
    ownerPinned:ownerPin!==null,
    mode:'DYNAMIC_DEVICE_BINDING',
   };
  },
  session(body){
   if(vaultConfigured())throw reject('VAULT_CONFIGURED','Owner KeyVault already initialized');
   const {deviceId,owner}=verifyDevice(body,'/api/owner-backup/deposit/session');
   for(const [id,s]of pending)if(s.expiresAt<=now())pending.delete(id);
   if(pending.size>=16)throw reject('BUSY','Too many pending deposit sessions');
   const pair=migrationKeyPair(),id=randomUUID(),expiresAt=now()+ttlMs,nonce=randomBytes(32).toString('base64url');
   const session={id,purpose:DEPOSIT_PURPOSE,deviceId,ownerAddress:owner,nonce,expiresAt,serverPublicKey:pair.publicKey,recipientFingerprint:digest(pair.publicKey)};
   pending.set(id,{...session,privateKey:pair.privateKey});
   return {session:{id:session.id,purpose:session.purpose,deviceId,ownerAddress:owner,nonce,expiresAt,serverPublicKey:pair.publicKey,recipientFingerprint:session.recipientFingerprint}};
  },
  commit(body){
   if(vaultConfigured())throw reject('VAULT_CONFIGURED','Owner KeyVault already initialized');
   const {deviceId,signed,owner}=verifyDevice(body,'/api/owner-backup/deposit/commit');
   onlyKeys(signed,['deviceId','action','timestamp','nonce','depositId','backupHash','upload','importMode']);
   const privateImport=signed.importMode==='PRIVATE_KEY';
   if(signed.importMode!==undefined&&!privateImport)throw reject('DEPOSIT','Unsupported import mode');
   if(typeof signed.depositId!=='string'||!/^[0-9a-f]{64}$/.test(signed.backupHash||''))throw reject('DEPOSIT','Malformed deposit commit');
   const row=pending.get(signed.depositId);pending.delete(signed.depositId);
   if(!row||row.deviceId!==deviceId||row.ownerAddress!==owner||row.expiresAt<=now())throw reject('DEPOSIT','Deposit session expired or unknown');
   const session={id:row.id,purpose:row.purpose,deviceId:row.deviceId,ownerAddress:row.ownerAddress,nonce:row.nonce,expiresAt:row.expiresAt,serverPublicKey:row.serverPublicKey,recipientFingerprint:row.recipientFingerprint};
   let plain;try{plain=privateImport?decryptPrivateKeyDepositPayload(row.privateKey,session,signed.upload):decryptDepositPayload(row.privateKey,session,signed.upload);}catch{throw reject('DEPOSIT','Deposit envelope rejected');}
   let keystore,password;
   try{
    const parsed=JSON.parse(plain.toString('utf8'));
    if(privateImport){
     onlyKeys(parsed,['type','privateKeyHex','backupPassword']);
     if(parsed.type!==PRIVATE_KEY_DEPOSIT_TYPE||typeof parsed.privateKeyHex!=='string'||!/^[0-9a-f]{64}$/.test(parsed.privateKeyHex))throw reject('DEPOSIT','Private key material invalid');
     password=parsed.backupPassword;
     if(typeof password!=='string'||!password||Buffer.byteLength(password,'utf8')>1024)throw reject('DEPOSIT','Encrypted backup password required');
     if(deriveOwnerHex41(parsed.privateKeyHex)!==owner)throw reject('BACKUP_ADDRESS_MISMATCH','Private key does not match approved Owner');
     const keyBytes=Buffer.from(parsed.privateKeyHex,'hex');
     try{
      if(createHash('sha256').update(keyBytes).digest('hex')!==signed.backupHash)throw reject('DEPOSIT','Private key digest mismatch');
      keystore=new Wallet('0x'+parsed.privateKeyHex).encryptSync(password);
      const json=JSON.parse(keystore);json.address=owner.slice(2);keystore=JSON.stringify(json);
     }finally{keyBytes.fill(0);parsed.privateKeyHex='';parsed.backupPassword='';}
    }else{
     onlyKeys(parsed,['keystore','password']);
     keystore=parsed.keystore;password=parsed.password;
    if(typeof keystore!=='string'||typeof password!=='string'||!password||Buffer.byteLength(password,'utf8')>1024||Buffer.byteLength(keystore,'utf8')>65536)throw reject('DEPOSIT','Deposit material invalid');
    if(!privateImport&&createHash('sha256').update(keystore).digest('hex')!==signed.backupHash)throw reject('DEPOSIT','backupHash mismatch');
    }
    const written=writeAuthorizedDualFiles({
     keystore,password,backupFile,passwordFile,expectedOwner:owner,
     intakeSource:BACKUP_INTAKE_IOS_TRONLINK,
     acl,repoRoot,dpapi,now,
     extra:{channel:privateImport?'ios-tronlink-official-private-key':'ios-tronlink-device-deposit',deviceId},
    });
    return {
     ...written,
     deviceId,
     ownerAddress:owner,
     ownerBase58:base58FromHex41(owner),
     importMode:privateImport?'PRIVATE_KEY':undefined,
    };
   }finally{
    if(Buffer.isBuffer(plain))plain.fill(0);
    if(typeof password==='string')password='';
    if(typeof keystore==='string')keystore='';
   }
  },
  /**
   * Hybrid Clipboard password-only deposit.
   * PWA ECDH seals password only; V3 keystore supplied from Windows stash (not re-uploaded).
   * Uses the Deposit session (PWA↔Windows). Wrong password leaves session consumable? No — session is one-shot;
   * caller may open a new session. Stash retry is owned by R537 service.
   *
   * @param {object} body device-signed envelope
   * @param {{keystoreUtf8:string,expectedTaskId:string}} stash
   */
  commitPasswordOnly(body,stash={}){
   if(vaultConfigured())throw reject('VAULT_CONFIGURED','Owner KeyVault already initialized');
   if(typeof stash?.keystoreUtf8!=='string'||!stash.keystoreUtf8)throw reject('STASH_EMPTY','V3 stash required');
   if(typeof stash?.expectedTaskId!=='string'||!stash.expectedTaskId)throw reject('TASK_MISMATCH','expectedTaskId required');
   const {deviceId,signed,owner}=verifyDevice(body,PASSWORD_DEPOSIT_ACTION);
   onlyKeys(signed,['deviceId','action','timestamp','nonce','depositId','backupHash','upload','taskId']);
   if(signed.taskId!==stash.expectedTaskId)throw reject('TASK_MISMATCH','taskId does not match stash binding');
   if(typeof signed.depositId!=='string'||!/^[0-9a-f]{64}$/.test(signed.backupHash||''))throw reject('DEPOSIT','Malformed password deposit');
   const stashDigest=createHash('sha256').update(stash.keystoreUtf8,'utf8').digest('hex');
   if(stashDigest!==signed.backupHash)throw reject('BACKUP_HASH_MISMATCH','backupHash does not match stash');
   if(typeof stash.expectedDigest==='string'&&stash.expectedDigest&&stash.expectedDigest!==signed.backupHash){
    throw reject('BACKUP_HASH_MISMATCH','stash digest binding mismatch');
   }
   const row=pending.get(signed.depositId);pending.delete(signed.depositId);
   if(!row||row.deviceId!==deviceId||row.ownerAddress!==owner||row.expiresAt<=now())throw reject('DEPOSIT','Deposit session expired or unknown');
   const session={id:row.id,purpose:row.purpose,deviceId:row.deviceId,ownerAddress:row.ownerAddress,nonce:row.nonce,expiresAt:row.expiresAt,serverPublicKey:row.serverPublicKey,recipientFingerprint:row.recipientFingerprint};
   let plain;
   try{plain=decryptPasswordOnlyPayload(row.privateKey,session,signed.upload);}
   catch{throw reject('DEPOSIT','Password-only envelope rejected');}
   let password,keystore=stash.keystoreUtf8;
   try{
    const parsed=JSON.parse(plain.toString('utf8'));
    onlyKeys(parsed,['type','password','taskId','backupHash']);
    if(parsed.type!==PASSWORD_ONLY_TYPE)throw reject('PASSWORD_ONLY_TYPE','PASSWORD_ONLY type required');
    if(parsed.taskId!==stash.expectedTaskId)throw reject('TASK_MISMATCH','encrypted taskId mismatch');
    if(String(parsed.backupHash||'').toLowerCase()!==signed.backupHash)throw reject('BACKUP_HASH_MISMATCH','encrypted backupHash mismatch');
    password=parsed.password;
    if(typeof password!=='string'||!password||Buffer.byteLength(password,'utf8')>1024)throw reject('DEPOSIT','Deposit material invalid');
    const written=writeAuthorizedDualFiles({
     keystore,password,backupFile,passwordFile,expectedOwner:owner,
     intakeSource:BACKUP_INTAKE_IOS_TRONLINK,
     acl,repoRoot,dpapi,now,
     extra:{channel:'ios-tronlink-password-only-deposit',deviceId,taskId:stash.expectedTaskId},
    });
    return {
     ...written,
     deviceId,
     ownerAddress:owner,
     ownerBase58:base58FromHex41(owner),
     passwordOnly:true,
     deposited:true,
    };
   }finally{
    if(Buffer.isBuffer(plain))plain.fill(0);
    if(typeof password==='string')password='';
    keystore='';
   }
  },
 };
}
