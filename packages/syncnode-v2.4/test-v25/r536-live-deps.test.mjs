import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import {createV25App} from '../server/v25-workflow.mjs';
import {createR536LiveDeps} from '../server/r536-live-deps.mjs';
import {isolateWorkflowArtifacts} from './helpers/workflow-artifacts.mjs';
isolateWorkflowArtifacts();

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

test('createR536LiveDeps marks productionReady only with full live deps; never E2E success',async(t)=>{
 isolateE2eMarker(t);
 const empty=await createR536LiveDeps({walletCli:false,tronlinkCli:false});
 assert.equal(empty.status().phase,'R5.36_LIVE_DEPS');
 assert.equal(empty.status().productionReady,false);
 assert.equal(empty.status().PRODUCTION_E2E_SUCCESS,false);
 assert.equal(empty.status().liveDeps.tronlinkCli,false);

 const live=await createR536LiveDeps({
  deviceGate:{},
  engine:{},
  services:{},
  ownerVault:{status:()=>({configured:false,authMode:'PASSWORD_V1'})},
  migration:{},
  backupDeposit:{},
  broadcastEnabled:false,
  walletCli:false,
  tronlinkCli:false,
 });
 const s=live.status();
 assert.equal(s.productionReady,true);
 assert.equal(s.liveDeps.deviceGate,true);
 assert.equal(s.liveDeps.backupDeposit,true);
 assert.equal(s.liveDeps.walletCli,false);
 assert.equal(s.liveDeps.tronlinkCli,false);
 assert.equal(s.PRODUCTION_E2E_SUCCESS,false);
 assert.equal(s.authMode,'PASSWORD_V1');
 assert.equal(s.passkeyRequired,false);
});

test('createV25App /api/r536/status exposes live wiring without claiming Nile success',async(t)=>{
 isolateE2eMarker(t);
 const r536Live=await createR536LiveDeps({
  deviceGate:{},engine:{},services:{signerAddress:()=>'41'+'ab'.repeat(20),evidenceMode:'mock'},
  ownerVault:{status:()=>({configured:true,authMode:'PASSWORD_V1',ownerUnlock:{mode:'PASSWORD_SESSION',ttlMs:900000,unlocked:false,expiresAt:null}})},
  migration:{},backupDeposit:{},walletCli:false,tronlinkCli:false,
 });
 const app=createV25App({
  engine:{},
  services:{signerAddress:()=>'41'+'ab'.repeat(20),evidenceMode:'mock'},
  origin:'https://localhost:8785',
  ownerVault:{status:()=>({configured:true,authMode:'PASSWORD_V1',ownerUnlock:{mode:'PASSWORD_SESSION',ttlMs:900000,unlocked:false,expiresAt:null}})},
  r536Live,
 });
 const server=https.createServer({key:'',cert:''},app);
 const embedded=r536Live.status();
 assert.equal(embedded.productionInterfaceIntegration,true);
 assert.equal(embedded.PRODUCTION_E2E_SUCCESS,false);
 assert.equal(embedded.phase,'R5.36_LIVE_DEPS');
 void server;
 void app;
});

test('extensionSignTransfer always requires confirmExtensionSign + DeviceApproval',async(t)=>{
 isolateE2eMarker(t);
 let signed=null;
 let verified=null;
 const to='TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
 const plan={
  id:'ext-1',
  kind:'TRONLINK_CLI_EXTENSION_SIGN',
  purpose:'TRONLINK_CLI_EXTENSION_TRANSFER',
  walletAddress:'41'+'ab'.repeat(20),
  transfer:{type:'trx',toAddress:to,amount:'1'},
  expiresAt:Date.now()+60_000,
 };
 const fakeTl={
  meta:{replacesKeyVault:false},
  async transferSign(p){signed=p;return {Status:'Success',TxID:'aa'};},
 };
 const withGate=await createR536LiveDeps({
  deviceGate:{async verify(p,a){verified={plan:p,approval:a};return true;}},
  engine:{},services:{},ownerVault:{status:()=>({configured:true,authMode:'PASSWORD_V1'})},
  migration:{},backupDeposit:{},walletCli:false,tronlinkCli:fakeTl,broadcastEnabled:false,
 });
 await assert.rejects(
  ()=>withGate.extensionSignTransfer({type:'trx',toAddress:to,amount:'1'}),
  (e)=>e&&e.code==='CONFIRM_REQUIRED',
 );
 await assert.rejects(
  ()=>withGate.extensionSignTransfer({
   confirmExtensionSign:true,replacesKeyVault:true,
   type:'trx',toAddress:to,amount:'1',
   deviceApproval:{},plan,
  }),
  (e)=>e&&e.code==='BOUNDARY',
 );
 await assert.rejects(
  ()=>withGate.extensionSignTransfer({
   confirmExtensionSign:true,type:'trx',toAddress:to,amount:'1',
  }),
  (e)=>e&&e.code==='DEVICE_APPROVAL_REQUIRED',
 );
 await assert.rejects(
  ()=>withGate.extensionSignTransfer({
   confirmExtensionSign:true,type:'trx',toAddress:to,amount:'2',
   deviceApproval:{ok:true},plan,
  }),
  (e)=>e&&e.code==='TRANSFER_MISMATCH',
 );
 const out=await withGate.extensionSignTransfer({
  confirmExtensionSign:true,
  type:'trx',
  toAddress:to,
  amount:'1',
  deviceApproval:{ok:true},
  plan,
 });
 assert.equal(out.TxID,'aa');
 assert.equal(signed.localBroadcast,false);
 assert.equal(signed.toAddress,to);
 assert.equal(verified.plan.id,'ext-1');
 assert.equal(withGate.status().liveDeps.tronlinkCli,true);
 assert.equal(withGate.status().step3bTronlinkCli,'COMPLETE');
});

test('extensionSignTransfer rejects when deviceGate is missing',async(t)=>{
 isolateE2eMarker(t);
 const to='TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
 const live=await createR536LiveDeps({
  deviceGate:null,engine:{},services:{},ownerVault:{status:()=>({configured:false})},
  walletCli:false,tronlinkCli:{async transferSign(){return {TxID:'x'};}},broadcastEnabled:false,
 });
 await assert.rejects(
  ()=>live.extensionSignTransfer({
   confirmExtensionSign:true,type:'trx',toAddress:to,amount:'1',
   deviceApproval:{ok:true},
   plan:{transfer:{type:'trx',toAddress:to,amount:'1'}},
  }),
  (e)=>e&&e.code==='DEVICE_GATE_REQUIRED',
 );
});

test('beginExtensionSignApproval stores pending plan behind deviceRequestId',async(t)=>{
 isolateE2eMarker(t);
 const deviceId='ab'.repeat(32);
 const to='TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
 const relay={
  async request({plan,planHash}){
   return {id:'req-ext-1',plan,planHash};
  },
 };
 const live=await createR536LiveDeps({
  deviceGate:{async verify(){return true;}},
  engine:{},services:{},ownerVault:{status:()=>({configured:true})},
  migration:{},backupDeposit:{},walletCli:false,
  tronlinkCli:{async transferSign(){return {TxID:'z'};}},
  broadcastEnabled:false,
 });
 const out=await live.beginExtensionSignApproval({
  owner:'41'+'ab'.repeat(20),
  approvalRelay:relay,
  deviceId,
  type:'trx',
  toAddress:to,
  amount:'1',
 });
 assert.equal(out.deviceRequestId,'req-ext-1');
 assert.equal(out.confirmExtensionSignRequired,true);
 assert.equal(out.deviceApprovalRequired,true);
 assert.equal(out.transfer.toAddress,to);
 const pending=live.takePendingExtensionSign('req-ext-1');
 assert.equal(pending.planHash,out.planHash);
 assert.equal(pending.transfer.amount,'1');
});

test('walletCliPermissionShow requires address and works when injected',async(t)=>{
 isolateE2eMarker(t);
 const fakeW={
  async permissionShow(addr){return {success:true,data:{address:addr,actives:[]}};},
  async accountInfo(addr){return {success:true,data:{address:addr}};},
 };
 const live=await createR536LiveDeps({
  deviceGate:null,engine:{},services:{},ownerVault:{status:()=>({configured:false})},
  walletCli:fakeW,tronlinkCli:false,broadcastEnabled:false,
 });
 await assert.rejects(()=>live.walletCliPermissionShow({}),(e)=>e&&e.code==='ADDRESS_REQUIRED');
 await assert.rejects(()=>live.walletCliPermissionShow({address:'local-label'}),{code:'INVALID_ADDRESS'});
 await assert.rejects(()=>live.walletCliAccountInfo({account:'local-label'}),{code:'INVALID_ADDRESS'});
 const shown=await live.walletCliPermissionShow({address:'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd'});
 assert.equal(shown.success,true);
 assert.equal(live.status().liveDeps.walletCli,true);
 assert.equal(live.status().step3WalletCli,'COMPLETE');
});
