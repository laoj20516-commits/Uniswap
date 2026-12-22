/**
 * Entry A — Windows Chrome TronLink extension.
 * Accepts only an official exported V3 Keystore JSON + its password.
 * Never reads TronLink LevelDB / IndexedDB / extension profile databases.
 */
import fs from 'node:fs';
import path from 'node:path';
import {BACKUP_INTAKE_LOCAL_EXTENSION} from './owner-backup-intake.mjs';
import {writeAuthorizedDualFiles} from './owner-backup-writer.mjs';
import {defaultAcl} from '../local-wallet-keyfile.mjs';

const reject=(code,message)=>Object.assign(Error(message||code),{code});

const LEVELDB_MARKERS=[
 /[\\/]Local Extension Settings[\\/]/i,
 /[\\/]IndexedDB[\\/]/i,
 /[\\/]LevelDB[\\/]/i,
 /[\\/]LOCK$/i,
 /MANIFEST-\d+$/i,
 /\.ldb$/i,
 /\.log$/i,
 /CURRENT$/i,
];

export function assertNotExtensionDatabasePath(filePath){
 if(typeof filePath!=='string')return;
 const normalized=path.resolve(filePath);
 for(const re of LEVELDB_MARKERS){
  if(re.test(normalized))throw reject('INTAKE_REFUSED','TronLink extension database paths are not a backup interface; export official V3 Keystore instead');
 }
}

/**
 * @param {{ keystoreText: string, password: string, backupFile: string, passwordFile: string, expectedOwner: string, keystorePath?: string, acl?: object, repoRoot?: string|null, dpapi?: object|null, now?: function }} args
 */
export function acceptLocalExtensionBackup({
 keystoreText,password,backupFile,passwordFile,expectedOwner,
 keystorePath,acl=defaultAcl(),repoRoot=null,dpapi=null,now=Date.now,
}){
 if(keystorePath!==undefined)assertNotExtensionDatabasePath(keystorePath);
 assertNotExtensionDatabasePath(backupFile);
 assertNotExtensionDatabasePath(passwordFile);
 if(typeof keystoreText!=='string'||!keystoreText.trim())throw reject('DEPOSIT','Official V3 Keystore text required');
 // Reject accidental paste of LevelDB binary / keyring dumps.
 const trimmed=keystoreText.trim().replace(/^\uFEFF/,'');
 if(trimmed.charCodeAt(0)!==0x7b)throw reject('BACKUP_FORMAT','Not official V3 Keystore JSON (must start with {)');
 if(/mnemonicPhase|keyring|\"mnemonic\"/i.test(trimmed)&&!/"crypto"\s*:/i.test(trimmed)&&!/"Crypto"\s*:/i.test(trimmed)){
  throw reject('INTAKE_REFUSED','Looks like keyring/mnemonic material; export official Keystore V3 only');
 }
 return writeAuthorizedDualFiles({
  keystore:trimmed,
  password,
  backupFile,
  passwordFile,
  expectedOwner,
  intakeSource:BACKUP_INTAKE_LOCAL_EXTENSION,
  acl,
  repoRoot,
  dpapi,
  now,
  extra:{channel:'windows-chrome-extension-export'},
 });
}

/** Load official V3 from an absolute export file path (not LevelDB). */
export function acceptLocalExtensionBackupFile({
 keystorePath,password,backupFile,passwordFile,expectedOwner,acl=defaultAcl(),repoRoot=null,dpapi=null,now=Date.now,
}){
 assertNotExtensionDatabasePath(keystorePath);
 if(typeof keystorePath!=='string'||!path.isAbsolute(keystorePath))throw reject('BACKUP_LOCATION','Keystore export path must be absolute');
 let text;
 try{text=fs.readFileSync(keystorePath,'utf8');}
 catch{throw reject('BACKUP_MISSING','Cannot read official V3 Keystore export file');}
 return acceptLocalExtensionBackup({
  keystoreText:text,password,backupFile,passwordFile,expectedOwner,
  keystorePath,acl,repoRoot,dpapi,now,
 });
}
