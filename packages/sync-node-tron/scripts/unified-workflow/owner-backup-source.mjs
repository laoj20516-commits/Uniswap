import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {defaultAcl,pathSafetyProblems} from '../local-wallet-keyfile.mjs';
import {hexAddress} from './policy.mjs';
import {createWindowsDpapi,isDpapiPasswordFile,unsealPasswordFromDisk} from './windows-dpapi.mjs';
import {readIntakeMetadata} from './owner-backup-intake.mjs';

const require=createRequire(import.meta.url);
// Frozen decryption path 3 (V3 keystore). Used only by acquireAuthorizedKey; migration Worker uses migration-v3.mjs.
const {decryptKeystore}=require('../tl-keyring-match-verify.cjs');

export const KEY_CUSTODY_TYPE='AUTHORIZED_V3_BACKUP';
const BACKUP_MAX_BYTES=64*1024,PASSWORD_MAX_BYTES=1024,PASSWORD_FILE_MAX_BYTES=8192;
const reject=(code,message)=>Object.assign(Error(message),{code});
// Reject before the KDF runs. scrypt N=2^18 is the largest accepted and stays inside decryptKeystore's memory cap.
const KDF_BOUNDS={
 scrypt:kp=>Number.isSafeInteger(kp.n)&&kp.n>=1024&&kp.n<=262144&&(kp.n&(kp.n-1))===0&&Number.isSafeInteger(kp.r)&&kp.r>=1&&kp.r<=8&&Number.isSafeInteger(kp.p)&&kp.p>=1&&kp.p<=4,
 pbkdf2:kp=>Number.isSafeInteger(kp.c)&&kp.c>=1000&&kp.c<=2000000&&(kp.prf===undefined||kp.prf==='hmac-sha256'),
};
export const BACKUP_PAUSE=Object.freeze({
 KEY_SOURCE_NOT_CONFIGURED:'未配置已授权的 V3 备份，工作流已暂停',
 BACKUP_MISSING:'已授权的备份文件不在配置的位置，工作流已暂停',
 BACKUP_LOCATION:'备份路径不在允许范围内，工作流已暂停',
 BACKUP_ACL:'备份文件未限制为仅本账户可读，工作流已暂停',
 BACKUP_FORMAT:'备份不是受支持的 V3 keystore，工作流已暂停',
 BACKUP_KDF_UNSUPPORTED:'备份的 KDF 超出受支持范围，工作流已暂停',
 BACKUP_PASSWORD_NOT_CONFIGURED:'备份的解密凭据尚未配置，工作流已暂停',
 BACKUP_PASSWORD_LOCATION:'解密凭据路径不在允许范围内，工作流已暂停',
 BACKUP_PASSWORD_ACL:'解密凭据文件未限制为仅本账户可读，工作流已暂停',
 BACKUP_PASSWORD_REJECTED:'配置的凭据无法解密该备份，工作流已暂停',
 BACKUP_ADDRESS_MISMATCH:'备份声明的地址与解出的密钥不一致，工作流已暂停',
 BACKUP_CHANGED:'备份内容与已批准计划不一致，工作流已暂停',
 KEY_CUSTODY_UNBOUND:'已批准的计划没有绑定已授权备份，工作流已暂停',
});

function locationGate(file,repoRoot,code){
 if(typeof file!=='string'||!path.isAbsolute(file))return code;
 try{return pathSafetyProblems(file,{repoRoot}).length?code:null;}catch{return code;}
}
/** Public identity from fstat only — never file contents. Includes inode + ns mtime when the platform exposes it. */
export function fileIdentityOf(st){
 const mtimeNs=st.mtimeNs!==undefined?st.mtimeNs.toString():(BigInt(Math.trunc(Number(st.mtimeMs)))*1000000n).toString();
 return `${st.dev.toString()}:${st.ino.toString()}:${st.size.toString()}:${mtimeNs}:${st.nlink.toString()}`;
}
/**
 * Open one absolute path, require a regular file, read through that fd, and re-check identity after the read.
 * Path/ACL gates still run first; the fd-bound fstat pair closes the check→read gap for that handle.
 */
function readGatedFile(file,{acl,repoRoot,maxBytes,locationCode,aclCode,missingCode,formatCode}){
 const where=locationGate(file,repoRoot,locationCode);if(where)throw reject(where,BACKUP_PAUSE[where]);
 let fd;
 try{fd=fs.openSync(file,'r');}catch{throw reject(missingCode,BACKUP_PAUSE[missingCode]);}
 try{
  const st=fs.fstatSync(fd,{bigint:true});
  if(!st.isFile()||st.size<=0n||st.size>BigInt(maxBytes))throw reject(formatCode,BACKUP_PAUSE[formatCode]);
  try{if(acl.inspect(file).problems.length)throw reject(aclCode,BACKUP_PAUSE[aclCode]);}catch(e){if(e?.code===aclCode)throw e;throw reject(aclCode,BACKUP_PAUSE[aclCode]);}
  const identity=fileIdentityOf(st);
  const bytes=Buffer.alloc(Number(st.size));
  for(let offset=0;offset<bytes.length;){
   const n=fs.readSync(fd,bytes,offset,bytes.length-offset,offset);
   if(n<=0)throw reject('BACKUP_CHANGED',BACKUP_PAUSE.BACKUP_CHANGED);
   offset+=n;
  }
  const after=fs.fstatSync(fd,{bigint:true});
  if(!after.isFile()||fileIdentityOf(after)!==identity)throw reject('BACKUP_CHANGED',BACKUP_PAUSE.BACKUP_CHANGED);
  try{if(acl.inspect(file).problems.length)throw reject(aclCode,BACKUP_PAUSE[aclCode]);}catch(e){if(e?.code===aclCode)throw e;throw reject(aclCode,BACKUP_PAUSE[aclCode]);}
  return {bytes,identity,size:Number(st.size)};
 }finally{fs.closeSync(fd);}
}
/** Public, deterministic description of the configured backup. No path and no credential. */
export function backupFormat(text){
 let ks;try{ks=JSON.parse(text.replace(/^\uFEFF/,''));}catch{return {problem:'BACKUP_FORMAT'};}
 const c=ks?.crypto??ks?.Crypto,kp=c?.kdfparams;
 if(ks?.version!==3||c?.cipher!=='aes-128-ctr'||!/^[0-9a-f]{32}$/i.test(c?.cipherparams?.iv??'')||!/^[0-9a-f]+$/i.test(c?.ciphertext??'')||c.ciphertext.length%2||c.ciphertext.length<64||c.ciphertext.length>8192||!/^(0x)?[0-9a-f]{64}$/i.test(c?.mac??''))return {problem:'BACKUP_FORMAT'};
 if(kp?.dklen!==32||!/^(?:[0-9a-f]{2}){16,64}$/i.test(kp.salt??'')||!Object.hasOwn(KDF_BOUNDS,c.kdf)||!KDF_BOUNDS[c.kdf](kp))return {problem:'BACKUP_KDF_UNSUPPORTED'};
 return {kdf:c.kdf,kdfWork:c.kdf==='scrypt'?kp.n:kp.c,address:ks.address};
}
/** A V3 keystore declares the Ethereum 40-hex address; TRON uses the same 20 bytes behind 0x41. Base58 is accepted too. */
export function declaredOwner(address){
 if(address===undefined||address===null||address==='')return null;
 if(typeof address!=='string')return false;
 const s=address.trim();
 if(/^(0x)?[0-9a-f]{40}$/i.test(s))return '41'+s.replace(/^0x/i,'').toLowerCase();
 try{return hexAddress(s);}catch{return false;}
}
function credentialGate(file,acl,repoRoot){
 const where=locationGate(file,repoRoot,'BACKUP_PASSWORD_LOCATION');if(where)return where;
 let st;try{st=fs.statSync(file,{bigint:true});}catch{return 'BACKUP_PASSWORD_NOT_CONFIGURED';}
 if(!st.isFile()||st.size<=0n||st.size>BigInt(PASSWORD_FILE_MAX_BYTES))return 'BACKUP_PASSWORD_NOT_CONFIGURED';
 try{return acl.inspect(file).problems.length?'BACKUP_PASSWORD_ACL':null;}catch{return 'BACKUP_PASSWORD_ACL';}
}
/**
 * Password-file version is a public file identity (dev/ino/size/mtimeNs/nlink), never password bytes.
 * Uses one open handle so the identity matches what a subsequent same-fd read would see at that moment.
 */
export function passwordFileVersion(file,{acl=defaultAcl(),repoRoot}={}){
 const gate=credentialGate(file,acl,repoRoot);if(gate)throw reject(gate,BACKUP_PAUSE[gate]);
 let fd;try{fd=fs.openSync(file,'r');}catch{throw reject('BACKUP_PASSWORD_NOT_CONFIGURED',BACKUP_PAUSE.BACKUP_PASSWORD_NOT_CONFIGURED);}
 try{
  const st=fs.fstatSync(fd,{bigint:true});
  if(!st.isFile()||st.size<=0n||st.size>BigInt(PASSWORD_FILE_MAX_BYTES))throw reject('BACKUP_PASSWORD_NOT_CONFIGURED',BACKUP_PAUSE.BACKUP_PASSWORD_NOT_CONFIGURED);
  return fileIdentityOf(st);
 }finally{fs.closeSync(fd);}
}
function readPassword(file,acl,repoRoot,{expectedIdentity=null,dpapi=null}={}){
 const {bytes,identity}=readGatedFile(file,{acl,repoRoot,maxBytes:PASSWORD_FILE_MAX_BYTES,locationCode:'BACKUP_PASSWORD_LOCATION',aclCode:'BACKUP_PASSWORD_ACL',missingCode:'BACKUP_PASSWORD_NOT_CONFIGURED',formatCode:'BACKUP_PASSWORD_NOT_CONFIGURED'});
 try{
  if(expectedIdentity!==null&&identity!==expectedIdentity)throw reject('BACKUP_CHANGED',BACKUP_PAUSE.BACKUP_CHANGED);
  const text=bytes.toString('utf8').replace(/(?:\r?\n)+$/,'');
  if(!text)throw reject('BACKUP_PASSWORD_NOT_CONFIGURED',BACKUP_PAUSE.BACKUP_PASSWORD_NOT_CONFIGURED);
  // DPAPI sealed files must be unwrapped; never treat the ciphertext as the V3 password. Plain test files skip DPAPI.
  let password=text;
  if(isDpapiPasswordFile(text)){
   try{password=unsealPasswordFromDisk(text,dpapi??createWindowsDpapi());}
   catch(e){if(e?.code==='DPAPI'||e?.code==='DPAPI_PLATFORM')throw reject('BACKUP_PASSWORD_REJECTED',BACKUP_PAUSE.BACKUP_PASSWORD_REJECTED);throw e;}
  }
  if(!password||Buffer.byteLength(password,'utf8')>PASSWORD_MAX_BYTES)throw reject('BACKUP_PASSWORD_NOT_CONFIGURED',BACKUP_PAUSE.BACKUP_PASSWORD_NOT_CONFIGURED);
  return {password,identity,passwordSource:isDpapiPasswordFile(text)?'DPAPI':'FILE'};
 }finally{bytes.fill(0);}
}
export function authorizedBackupSource({file,passwordFile}){
 if(typeof file!=='string'||typeof passwordFile!=='string')throw Error('authorized backup requires absolute file and passwordFile paths');
 return {type:'authorized-v3-backup',file,passwordFile};
}
export function keyCustodyReport(source,{acl=defaultAcl(),repoRoot}={}){
 const fail=(problem,extra)=>({supported:false,source:source?.type==='authorized-v3-backup'?'AUTHORIZED_V3_BACKUP':'UNSUPPORTED',type:KEY_CUSTODY_TYPE,problem,detail:BACKUP_PAUSE[problem],...extra});
 if(!source||source.type!=='authorized-v3-backup')return fail('KEY_SOURCE_NOT_CONFIGURED');
 const fileName=typeof source.file==='string'?path.basename(source.file):null;
 let bytes=null;
 try{
  let opened;
  try{opened=readGatedFile(source.file,{acl,repoRoot,maxBytes:BACKUP_MAX_BYTES,locationCode:'BACKUP_LOCATION',aclCode:'BACKUP_ACL',missingCode:'BACKUP_MISSING',formatCode:'BACKUP_FORMAT'});}
  catch(e){return fail(e?.code&&BACKUP_PAUSE[e.code]?e.code:'BACKUP_LOCATION',{fileName});}
  bytes=opened.bytes;
  const sha256=createHash('sha256').update(bytes).digest('hex');
  let text;try{text=bytes.toString('utf8');}finally{bytes.fill(0);bytes=null;}
  const fmt=backupFormat(text);
  if(fmt.problem)return fail(fmt.problem,{fileName,sha256,bytes:opened.size,fileIdentity:opened.identity});
  const addressDeclared=declaredOwner(fmt.address);
  if(addressDeclared===false)return fail('BACKUP_FORMAT',{fileName,sha256,bytes:opened.size,fileIdentity:opened.identity});
  if(typeof source.passwordFile!=='string')return fail('BACKUP_PASSWORD_NOT_CONFIGURED',{fileName,sha256,bytes:opened.size,fileIdentity:opened.identity,kdf:fmt.kdf,kdfWork:fmt.kdfWork,addressDeclared,credentialConfigured:false});
  let passwordFileVersionValue;
  try{passwordFileVersionValue=passwordFileVersion(source.passwordFile,{acl,repoRoot});}
  catch(e){return fail(e?.code&&BACKUP_PAUSE[e.code]?e.code:'BACKUP_PASSWORD_NOT_CONFIGURED',{fileName,sha256,bytes:opened.size,fileIdentity:opened.identity,kdf:fmt.kdf,kdfWork:fmt.kdfWork,addressDeclared,credentialConfigured:false});}
  const intake=readIntakeMetadata(source.file,{acl,repoRoot});
  return {
   supported:true,source:'AUTHORIZED_V3_BACKUP',type:KEY_CUSTODY_TYPE,fileName,sha256,bytes:opened.size,fileIdentity:opened.identity,
   kdf:fmt.kdf,kdfWork:fmt.kdfWork,addressDeclared,credentialConfigured:true,passwordFileVersion:passwordFileVersionValue,
   intakeSource:intake?.intakeSource??null,intakeDepositedAt:intake?.depositedAt??null,
   problem:null,detail:null,
  };
 }catch{if(bytes)bytes.fill(0);return fail('BACKUP_LOCATION',{fileName});}
}
/**
 * Parent-process reader for R5.33-A. Reads the two configured absolute paths after DeviceApproval.
 * Password file may be SYNCNODE_DPAPI_V1 sealed. Returns keystore + password for the Worker. Audit omits the password.
 */
export function loadAuthorizedMigrationBackup(source,{acl=defaultAcl(),repoRoot,sha256,expectedCredentialVersion=null,expectedBackupIdentity=null,now=Date.now,dpapi=null}={}){
 const report=keyCustodyReport(source,{acl,repoRoot});
 if(report.problem)throw reject(report.problem,report.detail);
 if(report.sha256!==sha256)throw reject('BACKUP_CHANGED',BACKUP_PAUSE.BACKUP_CHANGED);
 if(expectedCredentialVersion!==null&&report.passwordFileVersion!==expectedCredentialVersion)throw reject('BACKUP_CHANGED',BACKUP_PAUSE.BACKUP_CHANGED);
 if(expectedBackupIdentity!==null&&report.fileIdentity!==expectedBackupIdentity)throw reject('BACKUP_CHANGED',BACKUP_PAUSE.BACKUP_CHANGED);
 const keystoreReadAt=now();
 const opened=readGatedFile(source.file,{acl,repoRoot,maxBytes:BACKUP_MAX_BYTES,locationCode:'BACKUP_LOCATION',aclCode:'BACKUP_ACL',missingCode:'BACKUP_MISSING',formatCode:'BACKUP_FORMAT'});
 let keystore;
 try{
  if(opened.identity!==report.fileIdentity||createHash('sha256').update(opened.bytes).digest('hex')!==sha256)throw reject('BACKUP_CHANGED',BACKUP_PAUSE.BACKUP_CHANGED);
  try{keystore=opened.bytes.toString('utf8').replace(/^\uFEFF/,'');}finally{opened.bytes.fill(0);}
 }catch(e){opened.bytes.fill(0);throw e;}
 const passwordReadAt=now();
 const {password,identity:passwordIdentity,passwordSource}=readPassword(source.passwordFile,acl,repoRoot,{expectedIdentity:report.passwordFileVersion,dpapi});
 if(passwordIdentity!==report.passwordFileVersion)throw reject('BACKUP_CHANGED',BACKUP_PAUSE.BACKUP_CHANGED);
 return {
  keystore,
  password,
  audit:{
   keystoreSha256:sha256,
   fileIdentity:report.fileIdentity,
   passwordFileVersion:report.passwordFileVersion,
   passwordSource,
   keystoreReadAt,
   passwordReadAt,
   fileName:report.fileName,
   kdf:report.kdf,
   kdfWork:report.kdfWork,
   addressDeclared:report.addressDeclared,
   bytes:report.bytes,
   intakeSource:report.intakeSource??null,
  },
 };
}
/** Decrypts the configured backup in-process (legacy unified importAndSign). Migration Worker must not call this. */
export function acquireAuthorizedKey(source,{acl=defaultAcl(),repoRoot,sha256,decrypt=decryptKeystore,privateKeyOf,dpapi=null}){
 const material=loadAuthorizedMigrationBackup(source,{acl,repoRoot,sha256,dpapi});
 let pk=null;
 try{pk=decrypt(material.keystore,material.password);}catch{pk=null;}finally{if(typeof material.password==='string')material.password='';if(typeof material.keystore==='string')material.keystore='';}
 if(!pk)throw reject('BACKUP_PASSWORD_REJECTED',BACKUP_PAUSE.BACKUP_PASSWORD_REJECTED);
 const got=privateKeyOf(pk);
 if(material.audit.addressDeclared!==null&&material.audit.addressDeclared!==got.owner.hex41)throw reject('BACKUP_ADDRESS_MISMATCH',BACKUP_PAUSE.BACKUP_ADDRESS_MISMATCH);
 return got;
}
