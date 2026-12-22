import test from 'node:test';
import assert from 'node:assert/strict';
import {buildProductionE2eEvidence,isValidProductionE2eMarker,isNileTxId} from '../src/e2e-evidence.mjs';

test('E2E evidence stays false without Active#3 or USDT',()=>{
 const e=buildProductionE2eEvidence({
  ready:{OWNER_KEYVAULT_READY:true,authMode:'PASSWORD_V1'},
  live:{walletCli:true,broadcastEnabled:true},
  step4:{signerInActive3:false},
  step5:{},
 });
 assert.equal(e.PRODUCTION_E2E_SUCCESS,false);
 assert.equal(isValidProductionE2eMarker(e),false);
});

test('E2E evidence rejects event-only USDT without hex64 txID',()=>{
 const e=buildProductionE2eEvidence({
  ready:{OWNER_KEYVAULT_READY:true,authMode:'PASSWORD_V1'},
  step4:{signerInActive3:true,permissionTxId:'aa'.repeat(32)},
  step5:{event:'R536_STEP5_USDT_SUCCESS'},
  live:{walletCli:true,broadcastEnabled:true},
  chain:{signerInActive3:true},
 });
 assert.equal(e.gates.usdtCompleted,false);
 assert.equal(e.PRODUCTION_E2E_SUCCESS,false);
 assert.equal(isNileTxId('not-a-txid'),false);
});

test('E2E evidence true when READY + Active#3 + USDT gates hold',()=>{
 const e=buildProductionE2eEvidence({
  ready:{OWNER_KEYVAULT_READY:true,authMode:'PASSWORD_V1',ownerBase58:'TOwner'},
  step3:{event:'R536_STEP3_WALLET_CLI_RELEASED'},
  step4:{signerInActive3:true,permissionTxId:'aa'.repeat(32),signerBase58:'TSigner',broadcastEnabled:true},
  step5:{usdtTxId:'bb'.repeat(32),event:'R536_STEP5_USDT_SUCCESS'},
  live:{walletCli:true,broadcastEnabled:true,OWNER_KEYVAULT_READY:true,authMode:'PASSWORD_V1'},
  chain:{signerInActive3:true,activeIds:[2,3],permissionShowOk:true},
 });
 assert.equal(e.PRODUCTION_E2E_SUCCESS,true);
 assert.equal(e.steps.step6EvidencePack,true);
 assert.equal(isValidProductionE2eMarker(e),true);
 assert.equal(e.chain.usdtTxId,'bb'.repeat(32));
 assert.equal(e.gates.permissionTxRecorded,true);
});
