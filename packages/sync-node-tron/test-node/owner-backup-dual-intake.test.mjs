import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {fakeAcl} from './helpers/fake-acl.mjs';
import {A,KEY_A} from './helpers/unified-workflow-harness.mjs';
import {ethers} from '../scripts/unified-workflow/tron-adapters.mjs';
import {acceptLocalExtensionBackup,assertNotExtensionDatabasePath} from '../scripts/unified-workflow/owner-backup-local-extension.mjs';
import {BACKUP_INTAKE_IOS_TRONLINK,BACKUP_INTAKE_LOCAL_EXTENSION,readIntakeMetadata} from '../scripts/unified-workflow/owner-backup-intake.mjs';
import {writeAuthorizedDualFiles} from '../scripts/unified-workflow/owner-backup-writer.mjs';
import {authorizedBackupSource,keyCustodyReport,loadAuthorizedMigrationBackup} from '../scripts/unified-workflow/owner-backup-source.mjs';
import {createWindowsDpapi} from '../scripts/unified-workflow/windows-dpapi.mjs';

function dpapiStub(){
 const store=new Map();
 return createWindowsDpapi({
  protect:plain=>{const id=randomBytes(8).toString('hex');store.set(id,Buffer.from(plain));return Buffer.from(id).toString('base64');},
  unprotect:b64=>{const id=Buffer.from(b64,'base64').toString('utf8');return Buffer.from(store.get(id));},
 });
}

test('LOCAL_EXTENSION and IOS_TRONLINK write the same dual-file Vault input with distinct intake audit tags',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dual-intake-'));const acl=fakeAcl();const dpapi=dpapiStub();
 const password=randomBytes(12).toString('hex');
 const keystore=ethers.encryptKeystoreJsonSync(new ethers.Wallet('0x'+KEY_A),password,{scrypt:{N:1024,r:8,p:1}});
 const backupHash=createHash('sha256').update(keystore).digest('hex');
 try{
  const localBackup=path.join(dir,'authorized-backup.json'),localPass=path.join(dir,'authorized-backup.password');
  const local=acceptLocalExtensionBackup({
   keystoreText:keystore,password,backupFile:localBackup,passwordFile:localPass,expectedOwner:A,acl,repoRoot:null,dpapi,
  });
  assert.equal(local.intakeSource,BACKUP_INTAKE_LOCAL_EXTENSION);
  assert.equal(local.backupHash,backupHash);
  assert.equal(readIntakeMetadata(localBackup,{acl,repoRoot:null}).intakeSource,BACKUP_INTAKE_LOCAL_EXTENSION);
  const localReport=keyCustodyReport(authorizedBackupSource({file:localBackup,passwordFile:localPass}),{acl,repoRoot:null});
  assert.equal(localReport.intakeSource,BACKUP_INTAKE_LOCAL_EXTENSION);
  const localMaterial=loadAuthorizedMigrationBackup(authorizedBackupSource({file:localBackup,passwordFile:localPass}),{
   acl,repoRoot:null,sha256:backupHash,expectedBackupIdentity:localReport.fileIdentity,expectedCredentialVersion:localReport.passwordFileVersion,dpapi,
  });
  assert.equal(localMaterial.audit.intakeSource,BACKUP_INTAKE_LOCAL_EXTENSION);
  assert.equal(localMaterial.password,password);

  const iosDir=path.join(dir,'ios');fs.mkdirSync(iosDir);
  const iosBackup=path.join(iosDir,'authorized-backup.json'),iosPass=path.join(iosDir,'authorized-backup.password');
  const ios=writeAuthorizedDualFiles({
   keystore,password,backupFile:iosBackup,passwordFile:iosPass,expectedOwner:A,
   intakeSource:BACKUP_INTAKE_IOS_TRONLINK,acl,repoRoot:null,dpapi,extra:{channel:'ios-tronlink-device-deposit'},
  });
  assert.equal(ios.intakeSource,BACKUP_INTAKE_IOS_TRONLINK);
  assert.equal(keyCustodyReport(authorizedBackupSource({file:iosBackup,passwordFile:iosPass}),{acl,repoRoot:null}).intakeSource,BACKUP_INTAKE_IOS_TRONLINK);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('LOCAL_EXTENSION refuses TronLink LevelDB / extension database paths',()=>{
 assert.throws(()=>assertNotExtensionDatabasePath('C:/Users/x/AppData/Local/Google/Chrome/User Data/Default/Local Extension Settings/ibnejdfjmmkpcnlpebklmnkoeoihofec/000003.log'),e=>e.code==='INTAKE_REFUSED');
 assert.throws(()=>assertNotExtensionDatabasePath('D:/profile/IndexedDB/chrome-extension_ibnejdfjmmkpcnlpebklmnkoeoihofec_0.indexeddb.leveldb/CURRENT'),e=>e.code==='INTAKE_REFUSED');
 assert.doesNotThrow(()=>assertNotExtensionDatabasePath('C:/Users/x/Downloads/tronlink-a-keystore.json'));
});
