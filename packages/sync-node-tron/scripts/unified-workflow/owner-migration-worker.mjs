import {createHash} from 'node:crypto';
import {createVault} from '../local-wallet-vault.mjs';
import {deriveOwnerHex41,base58FromHex41} from '../local-wallet-keyfile.mjs';
import {SigningKey} from 'ethers';
import {decryptMigrationPayload} from './migration-transport.mjs';
import {decrypt} from './migration-v3.mjs';
import {digest,onlyKeys} from './policy.mjs';

// A single import per short-lived process. Never opens a wallet DB, keyring, .env or host backup path.
// R5.33-A: localBackup is {keystore,password} already read from Windows dual files (password may be DPAPI-unsealed). upload remains for transport unit tests only.
let text='';process.stdin.setEncoding('utf8');process.stdin.on('data',b=>{text+=b;if(Buffer.byteLength(text)>300000)process.exit(2);});
process.stdin.on('end',()=>{
 let plain,key,prfKey,recoveryKey,password;
 try{
  const job=JSON.parse(text);text='';
  if(job.session.ownerAddress!==job.expectedOwner||job.challenge.ownerAddress!==job.expectedOwner)throw Error('MIGRATION_TARGET');
  let payload;
  if(job.localBackup){
   if(job.upload!==undefined||job.privateKey!==undefined)throw Error('MIGRATION_SOURCE');
   onlyKeys(job.localBackup,['keystore','password']);
   payload=job.localBackup;
  }else if(job.upload){
   plain=decryptMigrationPayload(job.privateKey,job.session,job.upload);
   payload=JSON.parse(plain.toString('utf8'));
  }else throw Error('MIGRATION_SOURCE');
  if(Object.keys(payload).sort().join(',')!=='keystore,password'||typeof payload.keystore!=='string'||typeof payload.password!=='string'||createHash('sha256').update(payload.keystore).digest('hex')!==job.session.backupHash)throw Error('MIGRATION_BACKUP');
  password=payload.password;
  // V3 MAC + KDF → P; deriveAddress(P) must equal expected Owner A. Declared JSON address is checked but not trusted alone.
  const result=decrypt(payload.keystore,password);key=result.key;
  if(result.address!==job.expectedOwner)throw Error('MIGRATION_OWNER');
  if(result.addressDeclared!==null&&result.addressDeclared!==job.expectedOwner)throw Error('MIGRATION_OWNER');
  // R5.35: wrap keys arrive from the parent (PASSWORD_V1 mixed wrapKey + recovery). Worker never sees serverKey.
  const privateKeyHex=key.toString('hex');prfKey=Buffer.from(job.prfKey,'base64url');recoveryKey=Buffer.from(job.recoveryKey,'base64url');
  const deriveOwner=p=>{const hex41=deriveOwnerHex41(p);return {hex41,base58:base58FromHex41(hex41)};};
  const envelope=createVault({privateKeyHex,prfInput:Buffer.from(job.prfInput,'base64url'),prfOutput:prfKey,recoveryKey,vaultId:job.vaultId,rpId:job.rpId,credentialId:job.credentialId,deriveOwner,expectedOwner:{hex41:job.session.ownerAddress}});
  const signature=new SigningKey('0x'+privateKeyHex).sign('0x'+digest(job.challenge)).serialized;
  process.stdout.write(JSON.stringify({envelope,signature,keystore:payload.keystore,derivedOwner:result.address,addressDeclared:result.addressDeclared}));
 }catch{process.stdout.write(JSON.stringify({error:'MIGRATION_IMPORT_REJECTED'}));process.exitCode=1;}
 finally{for(const b of [plain,key,prfKey,recoveryKey])b?.fill?.(0);if(typeof password==='string')password='';}
});
