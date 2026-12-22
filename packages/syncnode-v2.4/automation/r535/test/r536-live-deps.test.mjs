import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createR536LiveDeps} from '../../../server/r536-live-deps.mjs';

function isolateE2eMarker(t,{markerPath=null}={}){
 const prevFile=process.env.R536_E2E_EVIDENCE_FILE;
 const prevDir=process.env.R536_EVIDENCE_DIR;
 process.env.R536_E2E_EVIDENCE_FILE=markerPath||path.join(os.tmpdir(),`r536-absent-e2e-${process.pid}-${Date.now()}.json`);
 delete process.env.R536_EVIDENCE_DIR;
 t.after(()=>{
  if(prevFile===undefined)delete process.env.R536_E2E_EVIDENCE_FILE;else process.env.R536_E2E_EVIDENCE_FILE=prevFile;
  if(prevDir===undefined)delete process.env.R536_EVIDENCE_DIR;else process.env.R536_EVIDENCE_DIR=prevDir;
 });
}

test('R5.36 live deps factory: incomplete vs complete injection',async(t)=>{
 isolateE2eMarker(t);
 const incomplete=await createR536LiveDeps({walletCli:false});
 assert.equal(incomplete.status().productionReady,false);
 assert.equal(incomplete.status().PRODUCTION_E2E_SUCCESS,false);

 const complete=await createR536LiveDeps({
  deviceGate:{verify:async()=>true},
  engine:{get:()=>({})},
  services:{signerAddress:()=>null},
  ownerVault:{status:()=>({configured:false,authMode:'PASSWORD_V1'})},
  migration:{commit:async()=>({})},
  backupDeposit:{target:()=>({})},
  walletCli:{
   meta:{engine:'MOCK'},
   async probe(){return {installed:true,version:'mock',network:'nile'};},
   async permissionShow(){return {success:true,data:{actives:[]}};} ,
   assertActiveIncludesSigner(){return {ok:true};},
  },
 });
 const s=complete.status();
 assert.equal(s.productionReady,true);
 assert.equal(s.liveDeps.walletCli,true);
 assert.equal(s.liveDeps.walletCliProbe.via,'INJECTED');
 assert.equal(s.PRODUCTION_E2E_SUCCESS,false);
 assert.match(s.note,/E2E incomplete|#6 evidence marker/i);
 assert.equal(s.step1LiveDeps,'COMPLETE');
});

test('R5.36 live deps reports E2E success only from validated marker file',async(t)=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'r536-e2e-'));
 const marker=path.join(dir,'PRODUCTION_E2E_SUCCESS.json');
 fs.writeFileSync(marker,JSON.stringify({
  PRODUCTION_E2E_SUCCESS:true,
  OWNER_KEYVAULT_READY:true,
  gates:{active3IncludesSigner:true,usdtCompleted:true},
  chain:{usdtTxId:'aa'.repeat(32),signerInActive3:true},
 })+'\n');
 isolateE2eMarker(t,{markerPath:marker});
 t.after(()=>{try{fs.rmSync(dir,{recursive:true,force:true});}catch{/* ignore */}});

 const live=await createR536LiveDeps({
  deviceGate:{},engine:{},services:{},
  ownerVault:{status:()=>({configured:true,authMode:'PASSWORD_V1'})},
  migration:{},backupDeposit:{},walletCli:false,
 });
 const s=live.status();
 assert.equal(s.PRODUCTION_E2E_SUCCESS,true);
 assert.equal(s.phase,'R5.36_E2E_COMPLETE');
 assert.equal(s.step6E2eEvidence,'COMPLETE');
 assert.equal(s.e2eEvidenceFile,marker);
});
