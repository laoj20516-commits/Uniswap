import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {onlyKeys} from './policy.mjs';
import {pathSafetyProblems} from '../local-wallet-keyfile.mjs';

// Metadata from an Apple-supported backup inventory. This module never opens a backup directory,
// a Keychain export, or another app's files. directKeyExport stays false for every result.
export const BackupType=Object.freeze({ICLOUD:'ICLOUD_DEVICE_BACKUP',ITUNES:'ITUNES_ENCRYPTED_BACKUP'});
const META_KEYS=['backupType','backupId','backupExists','encrypted','integrityVerified','walletAppIncluded','observedAt'];
const MAX_BYTES=4096;
const BACKUP_ID=/^[A-Za-z0-9._:-]{1,128}$/;
export const BACKUP_DETAIL=Object.freeze({
 INVALID_BACKUP_METADATA:'整机备份元数据无效，工作流已暂停',
 BACKUP_METADATA_MISSING:'未提供整机备份检测结果，工作流已暂停',
 BACKUP_METADATA_LOCATION:'整机备份元数据路径不在允许范围内，工作流已暂停',
 BACKUP_METADATA_ACL:'整机备份元数据未限制为仅本账户可读，工作流已暂停',
 BACKUP_NOT_FOUND:'未发现 iPhone 整机备份，工作流已暂停',
 UNSUPPORTED_BACKUP_TYPE:'整机备份类型不受支持，工作流已暂停',
 ITUNES_NOT_ENCRYPTED:'iTunes 备份未加密，不符合加密备份要求，工作流已暂停',
 WALLET_NOT_INCLUDED:'整机备份未包含钱包 App，工作流已暂停',
 INTEGRITY_NOT_VERIFIED:'整机备份完整性未验证，工作流已暂停',
 OFFICIAL_RECOVERY_REQUIRED:'整机备份不能直接导出私钥，需先完成钱包官方恢复',
});
const reject=code=>Object.assign(Error(BACKUP_DETAIL[code]||code),{code});

/**
 * Classify a backup inventory. A present, intact backup still cannot yield a private key:
 * recoveryStatus OFFICIAL_RECOVERY_REQUIRED means the wallet's own export is required next.
 */
export function inspectBackupMetadata(metadata){
 if(!metadata||typeof metadata!=='object'||Array.isArray(metadata)||Object.getPrototypeOf(metadata)!==Object.prototype)throw reject('INVALID_BACKUP_METADATA');
 try{onlyKeys(metadata,META_KEYS);}catch{throw reject('INVALID_BACKUP_METADATA');}
 if(typeof metadata.backupExists!=='boolean'||typeof metadata.encrypted!=='boolean')throw reject('INVALID_BACKUP_METADATA');
 if(metadata.integrityVerified!==undefined&&typeof metadata.integrityVerified!=='boolean')throw reject('INVALID_BACKUP_METADATA');
 if(metadata.walletAppIncluded!==undefined&&typeof metadata.walletAppIncluded!=='boolean')throw reject('INVALID_BACKUP_METADATA');
 if(!Number.isSafeInteger(metadata.observedAt)||metadata.observedAt<0)throw reject('INVALID_BACKUP_METADATA');
 if(typeof metadata.backupId!=='string'||!BACKUP_ID.test(metadata.backupId))throw reject('INVALID_BACKUP_METADATA');
 const result={backupType:metadata.backupType,backupId:metadata.backupId,backupExists:metadata.backupExists===true,encrypted:metadata.encrypted===true,integrity:'UNKNOWN',walletIncluded:'UNKNOWN',directKeyExport:false,recoveryStatus:'PENDING'};
 if(!result.backupExists){result.recoveryStatus='BACKUP_NOT_FOUND';return result;}
 if(![BackupType.ICLOUD,BackupType.ITUNES].includes(result.backupType)){result.recoveryStatus='UNSUPPORTED_BACKUP_TYPE';return result;}
 result.integrity=metadata.integrityVerified===true?'VALID':'NOT_VERIFIED';
 if(metadata.walletAppIncluded===true)result.walletIncluded='INCLUDED';
 else if(metadata.walletAppIncluded===false)result.walletIncluded='EXCLUDED';
 result.directKeyExport=false;
 // The iTunes backup password is not a wallet keystore password, and an unencrypted iTunes backup is not eligible.
 if(result.backupType===BackupType.ITUNES&&result.encrypted!==true)result.recoveryStatus='ITUNES_NOT_ENCRYPTED';
 else if(result.walletIncluded==='EXCLUDED')result.recoveryStatus='WALLET_NOT_INCLUDED';
 else if(result.integrity!=='VALID')result.recoveryStatus='INTEGRITY_NOT_VERIFIED';
 else result.recoveryStatus='OFFICIAL_RECOVERY_REQUIRED';
 return result;
}

// ownerKeyVerified is derived from the vault's recorded owner. Callers cannot pass it in.
export function backupRecoveryDecision({compatibility,vaultOwner,walletAddress}){
 if(!compatibility||typeof compatibility!=='object'||compatibility.directKeyExport!==false)throw reject('INVALID_BACKUP_METADATA');
 if(compatibility.recoveryStatus!=='OFFICIAL_RECOVERY_REQUIRED')return {recoveryStatus:compatibility.recoveryStatus,ownerKeyVerified:false};
 const ownerKeyVerified=typeof vaultOwner==='string'&&vaultOwner.length>0&&vaultOwner===walletAddress;
 return {recoveryStatus:ownerKeyVerified?'OWNER_KEY_VERIFIED':'OFFICIAL_RECOVERY_REQUIRED',ownerKeyVerified};
}

// The only backup fact that may enter a plan hash. Blocking results throw; they never become a key source.
export function planBackupCompatibility(report){
 if(!report||report.directKeyExport!==false)throw reject('INVALID_BACKUP_METADATA');
 if(report.problem)throw Object.assign(Error(report.detail||BACKUP_DETAIL[report.problem]||BACKUP_DETAIL.INVALID_BACKUP_METADATA),{code:report.problem});
 if(report.recoveryStatus!=='OFFICIAL_RECOVERY_REQUIRED')throw Object.assign(Error(report.detail||BACKUP_DETAIL[report.recoveryStatus]||BACKUP_DETAIL.INVALID_BACKUP_METADATA),{code:report.recoveryStatus||'INVALID_BACKUP_METADATA'});
 const idOk=typeof report.backupId==='string'&&BACKUP_ID.test(report.backupId);
 const typeOk=report.backupType===BackupType.ICLOUD||report.backupType===BackupType.ITUNES;
 const hashOk=typeof report.metadataSha256==='string'&&/^[0-9a-f]{64}$/.test(report.metadataSha256);
 if(!typeOk||!idOk||!hashOk||!['VALID','NOT_VERIFIED','UNKNOWN'].includes(report.integrity)||!['INCLUDED','EXCLUDED','UNKNOWN'].includes(report.walletIncluded))throw reject('INVALID_BACKUP_METADATA');
 return {backupType:report.backupType,backupId:report.backupId,encrypted:report.encrypted===true,integrity:report.integrity,walletIncluded:report.walletIncluded,directKeyExport:false,recoveryStatus:'OFFICIAL_RECOVERY_REQUIRED',metadataSha256:report.metadataSha256};
}

/** Read one reviewed metadata file. The file is an inventory, not a backup payload. */
export function readBackupCompatibility(file,{acl,repoRoot}={}){
 const fail=(problem,extra)=>({problem,detail:BACKUP_DETAIL[problem],directKeyExport:false,...extra});
 if(typeof file!=='string'||!path.isAbsolute(file))return fail('BACKUP_METADATA_LOCATION');
 try{if(pathSafetyProblems(file,{repoRoot}).length)return fail('BACKUP_METADATA_LOCATION');}catch{return fail('BACKUP_METADATA_LOCATION');}
 let st;try{st=fs.statSync(file);}catch{return fail('BACKUP_METADATA_MISSING');}
 if(!st.isFile()||st.size===0||st.size>MAX_BYTES)return fail('INVALID_BACKUP_METADATA');
 try{if(acl.inspect(file).problems.length)return fail('BACKUP_METADATA_ACL');}catch{return fail('BACKUP_METADATA_ACL');}
 let text;try{text=fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'');}catch{return fail('BACKUP_METADATA_LOCATION');}
 const metadataSha256=createHash('sha256').update(text).digest('hex');
 let metadata;try{metadata=JSON.parse(text);}catch{return fail('INVALID_BACKUP_METADATA',{metadataSha256});}
 let result;try{result=inspectBackupMetadata(metadata);}catch(error){return fail(error.code||'INVALID_BACKUP_METADATA',{metadataSha256});}
 return {...result,metadataSha256,problem:null,detail:BACKUP_DETAIL[result.recoveryStatus]};
}
