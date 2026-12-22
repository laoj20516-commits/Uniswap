import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import {buildV3HandoffEvidence,V3_HANDOFF_STEPS} from '../src/v3-handoff-evidence.mjs';
import {createR536LiveDeps} from '../../../server/r536-live-deps.mjs';

function isolateE2eMarker(t){
 const prevFile=process.env.R536_E2E_EVIDENCE_FILE;
 const prevDir=process.env.R536_EVIDENCE_DIR;
 process.env.R536_E2E_EVIDENCE_FILE=path.join(os.tmpdir(),`r536-absent-e2e-${process.pid}-${Date.now()}.json`);
 delete process.env.R536_EVIDENCE_DIR;
 t.after(()=>{
  if(prevFile===undefined)delete process.env.R536_E2E_EVIDENCE_FILE;else process.env.R536_E2E_EVIDENCE_FILE=prevFile;
  if(prevDir===undefined)delete process.env.R536_EVIDENCE_DIR;else process.env.R536_EVIDENCE_DIR=prevDir;
 });
}

test('V3 handoff evidence stays incomplete without PASSWORD_V1 vault',()=>{
 const e=buildV3HandoffEvidence({
  r536Status:{productionReady:true,liveDeps:{ownerVault:true,broadcastEnabled:false}},
  ownerVaultStatus:{configured:false,authMode:null},
 });
 assert.equal(e.OWNER_KEYVAULT_READY,false);
 assert.equal(e.PRODUCTION_E2E_SUCCESS,false);
 assert.equal(e.phase,'R5.36_2_V3_HANDOFF');
 assert.ok(V3_HANDOFF_STEPS.length>=8);
});

test('V3 handoff evidence READY when vault PASSWORD_V1 + readback; never E2E',()=>{
 const e=buildV3HandoffEvidence({
  r536Status:{productionReady:true,liveDeps:{ownerVault:true,broadcastEnabled:false}},
  ownerVaultStatus:{configured:true,authMode:'PASSWORD_V1',owner:'TOwner'},
  migrationEvidence:{readbackVerified:true,challengeVerified:true,addressVerified:true,authMode:'PASSWORD_V1',backupHash:'ab'.repeat(32),migrationId:'mig-1',transactionSigned:false},
 });
 assert.equal(e.OWNER_KEYVAULT_READY,true);
 assert.equal(e.gates.authModePasswordV1,true);
 assert.equal(e.PRODUCTION_E2E_SUCCESS,false);
 assert.equal(e.broadcastEnabled,false);
 assert.equal(e.migration.transactionSigned,false);
});

test('live deps expose v3HandoffEvidence helper',async(t)=>{
 isolateE2eMarker(t);
 const live=await createR536LiveDeps({
  deviceGate:{},engine:{},services:{},
  ownerVault:{status:()=>({configured:true,authMode:'PASSWORD_V1',owner:'TOwner'})},
  migration:{},backupDeposit:{},walletCli:false,
 });
 const snap=live.v3HandoffEvidence();
 assert.equal(snap.OWNER_KEYVAULT_READY,true);
 assert.equal(snap.PRODUCTION_E2E_SUCCESS,false);
 assert.equal(live.status().step1LiveDeps,'COMPLETE');
 assert.equal(live.status().step2V3Handoff,'COMPLETE');
 assert.equal(live.status().PRODUCTION_E2E_SUCCESS,false);
});
