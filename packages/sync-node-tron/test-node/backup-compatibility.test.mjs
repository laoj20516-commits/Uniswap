import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {createHash} from 'node:crypto';
import {inspectBackupMetadata,readBackupCompatibility,backupRecoveryDecision,BackupType,BACKUP_DETAIL} from '../scripts/unified-workflow/backup-compatibility.mjs';
import {STATES} from '../scripts/unified-workflow/policy.mjs';
import {harness,A,B} from './helpers/unified-workflow-harness.mjs';
import {fakeAcl} from './helpers/fake-acl.mjs';

const observedAt=1_700_000_000_000;
const base=(over)=>({backupType:BackupType.ICLOUD,backupId:'iphone-1',backupExists:true,encrypted:true,integrityVerified:true,walletAppIncluded:true,observedAt,...over});
const write=(dir,acl,body)=>{const file=path.join(dir,'device-backup.json');fs.writeFileSync(file,JSON.stringify(body));acl.restrict(file);return file;};

test('should keep device backups from ever counting as a private-key export',()=>{
 const found=inspectBackupMetadata(base());
 assert.equal(found.recoveryStatus,'OFFICIAL_RECOVERY_REQUIRED');assert.equal(found.directKeyExport,false);assert.equal(found.walletIncluded,'INCLUDED');assert.equal(found.integrity,'VALID');
 assert.equal(inspectBackupMetadata(base({backupExists:false})).recoveryStatus,'BACKUP_NOT_FOUND');
 assert.equal(inspectBackupMetadata(base({backupType:'LOCAL_FOLDER'})).recoveryStatus,'UNSUPPORTED_BACKUP_TYPE');
 assert.equal(inspectBackupMetadata(base({backupType:BackupType.ITUNES,encrypted:false})).recoveryStatus,'ITUNES_NOT_ENCRYPTED');
 assert.equal(inspectBackupMetadata(base({walletAppIncluded:false})).recoveryStatus,'WALLET_NOT_INCLUDED');
 assert.equal(inspectBackupMetadata(base({integrityVerified:false})).recoveryStatus,'INTEGRITY_NOT_VERIFIED');
 assert.equal(inspectBackupMetadata(base({backupType:BackupType.ITUNES})).directKeyExport,false);
 for(const extra of [{password:'itunes-backup-password'},{privateKey:'ab'.repeat(32)},{backupPath:'C:\\iTunes\\Backup'}])assert.throws(()=>inspectBackupMetadata({...base(),...extra}),e=>e.code==='INVALID_BACKUP_METADATA');
});

test('should pause on a missing, public, or malformed inventory and bind only a recoverable one into the plan hash',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'syncnode-backup-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const acl=fakeAcl();
 assert.equal(readBackupCompatibility(path.join(dir,'absent.json'),{acl,repoRoot:null}).problem,'BACKUP_METADATA_MISSING');
 const loose=path.join(dir,'loose.json');fs.writeFileSync(loose,JSON.stringify(base()));
 assert.equal(readBackupCompatibility(loose,{acl,repoRoot:null}).problem,'BACKUP_METADATA_ACL');
 assert.equal(readBackupCompatibility(path.join(dir,'inside.json'),{acl,repoRoot:dir}).problem,'BACKUP_METADATA_LOCATION');
 const blockedReport=readBackupCompatibility(write(dir,acl,base({backupExists:false})),{acl,repoRoot:null});
 assert.equal(blockedReport.problem,null);assert.equal(blockedReport.recoveryStatus,'BACKUP_NOT_FOUND');assert.equal(blockedReport.directKeyExport,false);
 const h=harness({backupCompatibility:()=>blockedReport});t.after(()=>h.store.close());
 await assert.rejects(()=>h.engine.prepareActivation(h.request,h.session),e=>e.code==='BACKUP_NOT_FOUND'&&e.message===BACKUP_DETAIL.BACKUP_NOT_FOUND);
 assert.equal(h.sent.length,0);

 const readyFile=write(dir,acl,base());
 const readyReport=readBackupCompatibility(readyFile,{acl,repoRoot:null});
 const otherDir=fs.mkdtempSync(path.join(os.tmpdir(),'syncnode-backup-b-'));t.after(()=>fs.rmSync(otherDir,{recursive:true,force:true}));
 const otherAcl=fakeAcl();
 const otherReport=readBackupCompatibility(write(otherDir,otherAcl,base({backupId:'iphone-2'})),{acl:otherAcl,repoRoot:null});
 assert.equal(readyReport.recoveryStatus,'OFFICIAL_RECOVERY_REQUIRED');assert.equal(otherReport.problem,null);
 const custody={type:'AUTHORIZED_V3_BACKUP',fileName:'wallet-a.json',sha256:'ab'.repeat(32),bytes:120,kdf:'scrypt',kdfWork:1024,addressDeclared:A};
 const withBackup=harness({backupCompatibility:()=>readyReport,keyCustody:()=>custody});t.after(()=>withBackup.store.close());
 const view=await withBackup.engine.prepareActivation(withBackup.request,withBackup.session);
 assert.equal(view.plan.backupCompatibility.directKeyExport,false);assert.equal(view.plan.backupCompatibility.recoveryStatus,'OFFICIAL_RECOVERY_REQUIRED');
 assert.equal(view.plan.backupCompatibility.metadataSha256,createHash('sha256').update(fs.readFileSync(readyFile,'utf8')).digest('hex'));
 assert.equal(view.plan.keyCustody.fileName,'wallet-a.json');
 const swapped=harness({backupCompatibility:()=>otherReport,keyCustody:()=>custody});t.after(()=>swapped.store.close());
 const second=await swapped.engine.prepareActivation(swapped.request,swapped.session);
 assert.notEqual(second.planHash,view.planHash);
 assert.equal(view.state,'AWAITING_OWNER_APPROVAL');assert.equal(STATES.includes('BACKUP_CHECKED'),false);assert.equal(STATES.length,12);
});

test('should derive owner-key verification from the vault owner, never from a caller flag',()=>{
 const compatibility={...inspectBackupMetadata(base()),metadataSha256:'cd'.repeat(32),problem:null,detail:BACKUP_DETAIL.OFFICIAL_RECOVERY_REQUIRED};
 const claimed={compatibility,vaultOwner:null,walletAddress:A,ownerKeyVerified:true};
 assert.deepEqual(backupRecoveryDecision(claimed),{recoveryStatus:'OFFICIAL_RECOVERY_REQUIRED',ownerKeyVerified:false});
 assert.deepEqual(backupRecoveryDecision({compatibility,vaultOwner:B,walletAddress:A}),{recoveryStatus:'OFFICIAL_RECOVERY_REQUIRED',ownerKeyVerified:false});
 assert.deepEqual(backupRecoveryDecision({compatibility,vaultOwner:A,walletAddress:A}),{recoveryStatus:'OWNER_KEY_VERIFIED',ownerKeyVerified:true});
 const excluded=inspectBackupMetadata(base({walletAppIncluded:false}));
 assert.equal(backupRecoveryDecision({compatibility:excluded,vaultOwner:A,walletAddress:A}).ownerKeyVerified,false);
});

test('should refuse a compatibility report that claims the backup can export a key, and wait for official recovery when no keystore is configured',async t=>{
 const h=harness({backupCompatibility:()=>({...inspectBackupMetadata(base()),directKeyExport:true,metadataSha256:'ab'.repeat(32),problem:null})});t.after(()=>h.store.close());
 await assert.rejects(()=>h.engine.prepareActivation(h.request,h.session),e=>e.code==='INVALID_BACKUP_METADATA');
 const waiting=harness({backupCompatibility:()=>({...inspectBackupMetadata(base()),metadataSha256:'ab'.repeat(32),problem:null,detail:BACKUP_DETAIL.OFFICIAL_RECOVERY_REQUIRED}),keyCustody:()=>({problem:'KEY_SOURCE_NOT_CONFIGURED',detail:'未配置已授权的 V3 备份，工作流已暂停'})});
 t.after(()=>waiting.store.close());
 await assert.rejects(()=>waiting.engine.prepareActivation(waiting.request,waiting.session),e=>e.code==='OFFICIAL_RECOVERY_REQUIRED'&&e.message===BACKUP_DETAIL.OFFICIAL_RECOVERY_REQUIRED);
 assert.equal(waiting.sent.length,0);
});
