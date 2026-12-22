import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {hexAddress} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {base58FromHex41} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';

const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const source=path.join(root,'mobile/app/src/main/java/com/syncnode/test/ApprovalReview.java');
const driver=path.join(root,'test/fixtures/android/ApprovalReviewCheck.java');

// No Android SDK is required: ApprovalReview has no Android/JSON imports. SYNCNODE_JAVAC points at a JDK javac when it is not on PATH.
function bundledJavacs(){
 const dir=path.join(root,'.toolchain','jdk');
 if(!fs.existsSync(dir))return [];
 return fs.readdirSync(dir).map(name=>path.join(dir,name,'bin',process.platform==='win32'?'javac.exe':'javac')).filter(file=>fs.existsSync(file));
}
function findJavac(){
 for(const candidate of [process.env.SYNCNODE_JAVAC,'javac',...bundledJavacs()].filter(Boolean)){
  if(spawnSync(candidate,['-version'],{encoding:'utf8'}).status===0)return candidate;
 }
 return null;
}

const D='ab'.repeat(32),OTHER_DEVICE='cd'.repeat(32);
const WALLET_A=hexAddress('TCbZ6avoQM3isTbw1AbyU5598aze5aibwd');
const X='41'+'5a'.repeat(20);
const NOW=1_000,EXP=600_000;
const row=({deviceId=D,requestOwner=X,workflowId='device-owner-binding:1',planId=workflowId,wallet=X,purpose='DEVICE_OWNER_BINDING',planDeviceId=D,ownerBase58=base58FromHex41(X),expiresAt=EXP,thisDevice=D,now=NOW}={})=>
 [deviceId,requestOwner,workflowId,planId,wallet,purpose,planDeviceId??'',ownerBase58??'',expiresAt,thisDevice,now].join('|');

test('Android approval review: binding is labeled, shows the full account, and anything unverified is refused',t=>{
 const javac=findJavac();
 if(!javac)return t.skip('no JDK javac (set SYNCNODE_JAVAC)');
 const java=path.join(path.dirname(javac),process.platform==='win32'?'java.exe':'java');
 const out=fs.mkdtempSync(path.join(os.tmpdir(),'approval-review-'));t.after(()=>fs.rmSync(out,{recursive:true,force:true}));
 const compiled=spawnSync(javac,['-encoding','UTF-8','-d',out,source,driver],{encoding:'utf8'});
 assert.equal(compiled.status,0,compiled.stderr);
 const cases={
  binding:row(),
  forgedDisplay:row({ownerBase58:base58FromHex41(WALLET_A)}),
  missingDisplay:row({ownerBase58:null}),
  otherDevicePlan:row({planDeviceId:OTHER_DEVICE}),
  unknownPurpose:row({purpose:'SOMETHING_NEW'}),
  nonStringPurpose:row({purpose:'<non-string>'}),
  workflow:row({purpose:'',workflowId:'wf-1',planDeviceId:null,ownerBase58:null}),
  migration:row({purpose:'SyncNode.V25.OwnerKeyMigration.InitializeOnly',workflowId:'mig-1',planDeviceId:null,ownerBase58:null}),
  expired:row({expiresAt:NOW}),
  wrongDevice:row({thisDevice:OTHER_DEVICE}),
  ownerMismatch:row({requestOwner:WALLET_A}),
  planIdMismatch:row({planId:'device-owner-binding:2'}),
 };
 // stdout.encoding exists from JDK 18; JDK 17 (the bundled Android toolchain) writes stdout in file.encoding.
 const ran=spawnSync(java,['-Dstdout.encoding=UTF-8','-Dfile.encoding=UTF-8','-cp',out,'com.syncnode.test.ApprovalReviewCheck',
  'base58|'+WALLET_A,'base58|'+X,...Object.values(cases)],{encoding:'utf8'});
 assert.equal(ran.status,0,ran.stderr);
 const lines=ran.stdout.trim().split(/\r?\n/);
 assert.equal(lines[0],'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd');
 assert.equal(lines[1],base58FromHex41(X));
 const result=Object.fromEntries(Object.keys(cases).map((name,i)=>{
  const [approvable,title,label,message]=lines[i+2].split('\t');
  return [name,{approvable:approvable==='true',title,label,message:message.replaceAll('\\n','\n')}];
 }));

 const b=result.binding;
 assert.equal(b.approvable,true);
 assert.equal(b.title,'设备绑定批准（不是交易）');
 assert.equal(b.label,'批准绑定');
 assert.ok(b.message.includes('\n'+base58FromHex41(X)+'\n'),'full Base58 account on its own line');
 assert.ok(b.message.includes(X),'full hex account');
 assert.match(b.message,/不会：签署任何交易、修改链上权限、转移资产/);
 assert.match(b.message,/不能代替任何交易或权限变更的批准/);
 assert.match(b.message,/已绑定的其他账户保持不变/);
 assert.match(b.message,/请点「拒绝」/);

 for(const name of ['forgedDisplay','missingDisplay','otherDevicePlan','unknownPurpose','nonStringPurpose','expired','wrongDevice','ownerMismatch','planIdMismatch']){
  assert.equal(result[name].approvable,false,name);
  assert.equal(result[name].label,'null',name);
  assert.match(result[name].message,/默认拒绝/,name);
 }
 assert.ok(result.forgedDisplay.message.includes(base58FromHex41(X)),'refusal names the real account');

 assert.equal(result.workflow.approvable,true);
 assert.equal(result.workflow.title,'确认授权计划');
 assert.doesNotMatch(result.workflow.title+result.workflow.message,/绑定/);
 assert.equal(result.migration.approvable,true);
 assert.match(result.migration.message,/InitializeOnly，不签交易/);
});
