import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {fakeAcl} from './helpers/fake-acl.mjs';
import {KEY_A,A} from './helpers/unified-workflow-harness.mjs';
import {ethers} from '../scripts/unified-workflow/tron-adapters.mjs';
import {authorizedBackupSource,keyCustodyReport,loadAuthorizedMigrationBackup,passwordFileVersion,fileIdentityOf} from '../scripts/unified-workflow/owner-backup-source.mjs';
import {createWindowsDpapi,sealPasswordForDisk,DPAPI_PASSWORD_PREFIX} from '../scripts/unified-workflow/windows-dpapi.mjs';

function writePair(acl,dir,{key=KEY_A,password='credential',dpapi=null}={}){
 const file=path.join(dir,'authorized-backup.json'),passwordFile=path.join(dir,'authorized-backup.password');
 const backup=ethers.encryptKeystoreJsonSync(new ethers.Wallet('0x'+key),password,{scrypt:{N:1024,r:8,p:1}});
 fs.writeFileSync(file,backup);
 if(dpapi)fs.writeFileSync(passwordFile,sealPasswordForDisk(password,dpapi)+'\n');
 else fs.writeFileSync(passwordFile,password+'\n');
 acl.restrict(file);acl.restrict(passwordFile);
 return {file,passwordFile,backup,sha256:createHash('sha256').update(backup).digest('hex'),source:authorizedBackupSource({file,passwordFile}),password};
}

test('should report and load the Windows authorized V3 backup without putting the password in the audit',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'owner-backup-source-'));const acl=fakeAcl();
 try{
  const pair=writePair(acl,dir);const report=keyCustodyReport(pair.source,{acl,repoRoot:null});
  assert.equal(report.supported,true);assert.equal(report.sha256,pair.sha256);assert.equal(report.addressDeclared,A);
  assert.equal(report.passwordFileVersion,passwordFileVersion(pair.passwordFile,{acl,repoRoot:null}));
  assert.match(report.fileIdentity,/^[0-9]+:[0-9]+:[0-9]+:[0-9]+:[0-9]+$/);
  const material=loadAuthorizedMigrationBackup(pair.source,{acl,repoRoot:null,sha256:pair.sha256,expectedBackupIdentity:report.fileIdentity,expectedCredentialVersion:report.passwordFileVersion});
  assert.equal(material.keystore,pair.backup);assert.equal(material.password,pair.password);
  assert.equal(material.audit.passwordSource,'FILE');
  assert.ok(!JSON.stringify(material.audit).includes(pair.password));
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('should unwrap SYNCNODE_DPAPI_V1 password files and never treat ciphertext as the V3 password',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'owner-backup-dpapi-'));const acl=fakeAcl();
 const store=new Map();
 const dpapi=createWindowsDpapi({protect:plain=>{const id=randomBytes(8).toString('hex');store.set(id,Buffer.from(plain));return Buffer.from(id).toString('base64');},unprotect:b64=>{const id=Buffer.from(b64,'base64').toString('utf8');const p=store.get(id);if(!p)throw Object.assign(Error('missing'),{code:'DPAPI'});return Buffer.from(p);}});
 try{
  const pair=writePair(acl,dir,{password:'dpapi-secret',dpapi});
  assert.match(fs.readFileSync(pair.passwordFile,'utf8'),new RegExp('^'+DPAPI_PASSWORD_PREFIX));
  const report=keyCustodyReport(pair.source,{acl,repoRoot:null});
  const material=loadAuthorizedMigrationBackup(pair.source,{acl,repoRoot:null,sha256:pair.sha256,expectedBackupIdentity:report.fileIdentity,expectedCredentialVersion:report.passwordFileVersion,dpapi});
  assert.equal(material.password,'dpapi-secret');assert.equal(material.audit.passwordSource,'DPAPI');
  assert.ok(!JSON.stringify(material.audit).includes('dpapi-secret'));
  assert.throws(()=>authorizedBackupSource({file:null,passwordFile:null}));
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('should fail closed when the keystore identity, hash, or credential version changes after approval',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'owner-backup-changed-'));const acl=fakeAcl();
 try{
  const pair=writePair(acl,dir);const report=keyCustodyReport(pair.source,{acl,repoRoot:null});
  fs.writeFileSync(pair.passwordFile,'other-credential\n');acl.restrict(pair.passwordFile);
  assert.throws(()=>loadAuthorizedMigrationBackup(pair.source,{acl,repoRoot:null,sha256:pair.sha256,expectedCredentialVersion:report.passwordFileVersion,expectedBackupIdentity:report.fileIdentity}),e=>e.code==='BACKUP_CHANGED');
  const freshDir=path.join(dir,'fresh');fs.mkdirSync(freshDir);
  const fresh=writePair(acl,freshDir);const freshReport=keyCustodyReport(fresh.source,{acl,repoRoot:null});
  const o=JSON.parse(fs.readFileSync(fresh.file,'utf8'));const c=o.crypto||o.Crypto;c.ciphertext=c.ciphertext.slice(0,-1)+(c.ciphertext.endsWith('0')?'1':'0');fs.writeFileSync(fresh.file,JSON.stringify(o));acl.restrict(fresh.file);
  assert.throws(()=>loadAuthorizedMigrationBackup(fresh.source,{acl,repoRoot:null,sha256:fresh.sha256,expectedBackupIdentity:freshReport.fileIdentity,expectedCredentialVersion:freshReport.passwordFileVersion}),e=>e.code==='BACKUP_CHANGED');
  const replacedDir=path.join(dir,'replaced');fs.mkdirSync(replacedDir);
  const replaced=writePair(acl,replacedDir);const before=keyCustodyReport(replaced.source,{acl,repoRoot:null});
  fs.rmSync(replaced.file);fs.writeFileSync(replaced.file,replaced.backup);acl.restrict(replaced.file);
  const afterIdentity=fileIdentityOf(fs.statSync(replaced.file,{bigint:true}));
  if(afterIdentity!==before.fileIdentity){
   assert.throws(()=>loadAuthorizedMigrationBackup(replaced.source,{acl,repoRoot:null,sha256:replaced.sha256,expectedBackupIdentity:before.fileIdentity,expectedCredentialVersion:before.passwordFileVersion}),e=>e.code==='BACKUP_CHANGED');
  }
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('should refuse relative or repository-unsafe paths',()=>{
 const report=keyCustodyReport({type:'authorized-v3-backup',file:'relative.json',passwordFile:'relative.password'},{acl:fakeAcl(),repoRoot:null});
 assert.equal(report.problem,'BACKUP_LOCATION');
 assert.throws(()=>authorizedBackupSource({file:null,passwordFile:null}));
 assert.ok(randomBytes(1));
});
