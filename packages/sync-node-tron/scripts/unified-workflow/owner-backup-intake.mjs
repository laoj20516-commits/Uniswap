/**
 * R5.33-A dual intake identity (audit only). Same Vault core for both.
 * LOCAL_EXTENSION = Windows Chrome TronLink official V3 export
 * IOS_TRONLINK    = iPhone TronLink clipboard/QR → SyncNodeDevice ECDH
 */
import fs from 'node:fs';
import path from 'node:path';
import {defaultAcl,pathSafetyProblems} from '../local-wallet-keyfile.mjs';

export const BACKUP_INTAKE_LOCAL_EXTENSION='LOCAL_EXTENSION';
export const BACKUP_INTAKE_IOS_TRONLINK='IOS_TRONLINK';
export const BACKUP_INTAKE_SOURCES=Object.freeze([BACKUP_INTAKE_LOCAL_EXTENSION,BACKUP_INTAKE_IOS_TRONLINK]);
export const INTAKE_META_FILE='authorized-backup.intake.json';

export function isBackupIntakeSource(value){
 return typeof value==='string'&&BACKUP_INTAKE_SOURCES.includes(value);
}

export function intakeMetaPath(backupFile){
 return path.join(path.dirname(backupFile),INTAKE_META_FILE);
}

/** Best-effort public intake facts. Missing sidecar is legacy (null). */
export function readIntakeMetadata(backupFile,{acl=defaultAcl(),repoRoot=null}={}){
 const file=intakeMetaPath(backupFile);
 try{
  if(typeof file!=='string'||!path.isAbsolute(file)||pathSafetyProblems(file,{repoRoot}).length)return null;
  if(acl.inspect(file).problems.length)return null;
  const meta=JSON.parse(fs.readFileSync(file,'utf8'));
  if(!meta||meta.version!==1||!isBackupIntakeSource(meta.intakeSource))return null;
  return {
   intakeSource:meta.intakeSource,
   depositedAt:meta.depositedAt??null,
   backupHash:typeof meta.backupHash==='string'?meta.backupHash:null,
  };
 }catch{return null;}
}
