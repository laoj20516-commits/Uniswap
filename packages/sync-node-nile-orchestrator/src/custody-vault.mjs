import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, randomUUID, createCipheriv, createDecipheriv, hkdfSync } from 'node:crypto';
import { TronWeb, utils } from 'tronweb';
import { address, check, copy, canonical } from './policy.mjs';

const validId=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id);
const ownerId=userId=>{check(typeof userId==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(userId),'Invalid custody user ID');return userId;};
// Encrypted software vault. Requires a high-entropy master key from the host secret configuration.
// New keys or explicit local administrative import; no browser import or private-key export API.
export class CustodyVault {
 #directory; #master;
 constructor({directory,masterKey=process.env.SYNCNODE_CUSTODY_MASTER_KEY}){
  check(typeof masterKey==='string'&&/^[a-fA-F0-9]{64}$/.test(masterKey)&&!/^([a-fA-F0-9])\1{63}$/.test(masterKey),'A random 32-byte custody master key is required');
  this.#master=Buffer.from(masterKey,'hex');this.#directory=path.resolve(directory);fs.mkdirSync(this.#directory,{recursive:true,mode:0o700});
 }
 #file(id){check(validId(id),'Invalid wallet ID');return path.join(this.#directory,`${id}.json`);}
 #derive(salt){check(this.#master,'Vault closed');return Buffer.from(hkdfSync('sha256',this.#master,salt,Buffer.from('syncnode-custody-v1'),32));}
 #open(id,userId){
  ownerId(userId);const file=this.#file(id);let key,plain;
  try{
   const record=JSON.parse(fs.readFileSync(file,'utf8')),m=record.metadata;
   check(m.version===1&&m.id===id&&m.userId===userId,'Wallet ownership mismatch');
   for(const [field,length]of [['salt',64],['iv',24],['tag',32],['ciphertext',64]])check(typeof record[field]==='string'&&new RegExp(`^[a-f0-9]{${length}}$`).test(record[field]),'Invalid vault encoding');
   key=this.#derive(Buffer.from(record.salt,'hex'));
   const cipher=createDecipheriv('aes-256-gcm',key,Buffer.from(record.iv,'hex'));
   cipher.setAAD(Buffer.from(canonical(m)));cipher.setAuthTag(Buffer.from(record.tag,'hex'));
   plain=Buffer.concat([cipher.update(Buffer.from(record.ciphertext,'hex')),cipher.final()]);
   check(address(TronWeb.address.fromPrivateKey(plain.toString('hex')))===m.account,'Vault account mismatch');
   return {metadata:copy(m),secret:Buffer.from(plain)};
  }catch{throw Error('Wallet unavailable, unauthorized or vault authentication failed');}
  finally{key?.fill(0);plain?.fill(0);}
 }
 createWallet({userId}){return this.#store({userId});}
 importFromEnvironment({userId,expectedAccount,env=process.env,variable="SYNCNODE_CUSTODY_IMPORT_KEY"}){
  const value=env[variable];
  check(typeof value==="string"&&/^[a-fA-F0-9]{64}$/.test(value),"Missing or invalid import key");
  return this.#store({userId,value,expectedAccount:address(expectedAccount)});
 }
 #store({userId,value,expectedAccount}){
  ownerId(userId);let secret,key;
  try{
   let base58;
   if(value){secret=Buffer.from(value,'hex');base58=TronWeb.address.fromPrivateKey(value);check(base58,'Invalid import key');check(address(base58)===expectedAccount,'Import key does not match expected account');}
   else do{secret?.fill(0);secret=randomBytes(32);base58=TronWeb.address.fromPrivateKey(secret.toString('hex'));}while(!base58);
   const metadata={version:1,id:randomUUID(),userId,account:address(base58),base58,createdAt:Date.now(),network:'nile'};
   const salt=randomBytes(32),iv=randomBytes(12);key=this.#derive(salt);
   const cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from(canonical(metadata)));
   const ciphertext=Buffer.concat([cipher.update(secret),cipher.final()]);
   const record={metadata,salt:salt.toString('hex'),iv:iv.toString('hex'),tag:cipher.getAuthTag().toString('hex'),ciphertext:ciphertext.toString('hex')};
   const fd=fs.openSync(this.#file(metadata.id),'wx',0o600);
   try{fs.writeFileSync(fd,JSON.stringify(record,null,2)+'\n');fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
   return copy(metadata);
  }finally{secret?.fill(0);key?.fill(0);}
 }
 describe({walletId,userId}){const r=this.#open(walletId,userId);r.secret.fill(0);return r.metadata;}
 signingBackend({walletId,userId}){
  const metadata=this.describe({walletId,userId});
  return {account:metadata.account,sign:async tx=>{
   const r=this.#open(walletId,userId);
   try{return utils.crypto.signTransaction(r.secret.toString('hex'),copy(tx));}finally{r.secret.fill(0);}
  }};
 }
 close(){this.#master?.fill(0);this.#master=null;}
}
