/**
 * Shared Windows dual-file writer for R5.33-A.
 * Two intakes converge here — never LevelDB / extension DB as a backup interface.
 */
import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {hexAddress} from './policy.mjs';
import {backupFormat,declaredOwner,fileIdentityOf} from './owner-backup-source.mjs';
import {decrypt} from './migration-v3.mjs';
import {createWindowsDpapi,sealPasswordForDisk} from './windows-dpapi.mjs';
import {defaultAcl,ensurePrivateDir,pathSafetyProblems} from '../local-wallet-keyfile.mjs';
import {
 BACKUP_INTAKE_LOCAL_EXTENSION,
 BACKUP_INTAKE_IOS_TRONLINK,
 BACKUP_INTAKE_SOURCES,
 isBackupIntakeSource,
 intakeMetaPath,
} from './owner-backup-intake.mjs';

export {
 BACKUP_INTAKE_LOCAL_EXTENSION,
 BACKUP_INTAKE_IOS_TRONLINK,
 BACKUP_INTAKE_SOURCES,
 isBackupIntakeSource,
 intakeMetaPath,
};

const reject=(code,message)=>Object.assign(Error(message||code),{code});

function writeAtomicPrivate(file,text,{acl,repoRoot}){
 if(typeof file!=='string'||!path.isAbsolute(file)||pathSafetyProblems(file,{repoRoot}).length){
  throw reject('BACKUP_LOCATION','Deposit path must be absolute and outside the repository');
 }
 const dir=path.dirname(file);ensurePrivateDir(dir,{acl,repoRoot});
 const tmp=path.join(dir,`.deposit-${path.basename(file)}.${randomBytes(6).toString('hex')}`);
 try{
  fs.writeFileSync(tmp,text,{flag:'wx',mode:0o600});
  acl.restrict(tmp);
  if(fs.readFileSync(tmp,'utf8')!==text)throw reject('WRITE_VERIFY','Deposit write verify failed');
  try{fs.rmSync(file,{force:true});}catch{/* first write */}
  fs.renameSync(tmp,file);
  acl.restrict(file);
 }catch(e){
  try{fs.rmSync(tmp,{force:true});}catch{/* ignore */}
  if(e?.code)throw e;
  throw reject('WRITE_FAILED',String(e?.message||e).slice(0,200));
 }
}

/**
 * Validate official V3 text + password, write ACL V3 + DPAPI password + intake sidecar.
 */
export function writeAuthorizedDualFiles({
 keystore,password,backupFile,passwordFile,expectedOwner,intakeSource,
 acl=defaultAcl(),repoRoot=null,dpapi=null,now=Date.now,extra={},
}){
 if(!isBackupIntakeSource(intakeSource))throw reject('INTAKE_SOURCE','intakeSource must be LOCAL_EXTENSION or IOS_TRONLINK');
 if(typeof keystore!=='string'||typeof password!=='string'||!password)throw reject('DEPOSIT','Deposit material invalid');
 if(Buffer.byteLength(password,'utf8')>1024||Buffer.byteLength(keystore,'utf8')>65536)throw reject('DEPOSIT','Deposit material invalid');
 if(typeof backupFile!=='string'||typeof passwordFile!=='string')throw reject('BACKUP_LOCATION','Dual-file paths required');
 if(path.dirname(backupFile)!==path.dirname(passwordFile))throw reject('BACKUP_LOCATION','Backup and password files must share one drop directory');
 const owner=hexAddress(expectedOwner);
 const fmt=backupFormat(keystore);
 if(fmt.problem)throw reject(fmt.problem,'Keystore format rejected');
 const declared=declaredOwner(fmt.address);
 if(declared===false)throw reject('BACKUP_FORMAT','Keystore address rejected');
 if(declared!==null&&declared!==owner)throw reject('BACKUP_ADDRESS_MISMATCH','Declared address is not wallet A');
 // Reject wrong TronLink export passwords at Deposit — do not land dual files that fail InitializeOnly MAC.
 let unlocked=null;
 try{
  unlocked=decrypt(keystore,password);
  if(unlocked.address!==owner)throw reject('BACKUP_ADDRESS_MISMATCH','Derived Owner does not match bound device Owner');
  if(unlocked.addressDeclared!==null&&unlocked.addressDeclared!==owner)throw reject('BACKUP_ADDRESS_MISMATCH','Declared address is not wallet A');
 }catch(e){
  if(e?.code)throw e;
  throw reject('BACKUP_PASSWORD_REJECTED','Keystore password rejected (V3 MAC mismatch)');
 }finally{
  unlocked?.key?.fill?.(0);
 }
 const backupHash=createHash('sha256').update(keystore).digest('hex');
 const sealed=sealPasswordForDisk(password,dpapi??createWindowsDpapi());
 writeAtomicPrivate(backupFile,keystore,{acl,repoRoot});
 try{writeAtomicPrivate(passwordFile,sealed+'\n',{acl,repoRoot});}
 catch(e){try{fs.rmSync(backupFile,{force:true});}catch{/* ignore */}throw e;}
 const st=fs.statSync(backupFile,{bigint:true});
 const meta={
  version:1,
  intakeSource,
  depositedAt:now(),
  backupHash,
  fileName:path.basename(backupFile),
  bytes:Number(st.size),
  fileIdentity:fileIdentityOf(st),
  addressDeclared:declared,
  kdf:fmt.kdf,
  kdfWork:fmt.kdfWork,
  expectedOwner:owner,
  ...extra,
 };
 writeAtomicPrivate(intakeMetaPath(backupFile),JSON.stringify(meta)+'\n',{acl,repoRoot});
 return {
  deposited:true,
  intakeSource,
  backupHash,
  fileName:meta.fileName,
  bytes:meta.bytes,
  fileIdentity:meta.fileIdentity,
  addressDeclared:declared,
  kdf:fmt.kdf,
  kdfWork:fmt.kdfWork,
  credentialConfigured:true,
 };
}
