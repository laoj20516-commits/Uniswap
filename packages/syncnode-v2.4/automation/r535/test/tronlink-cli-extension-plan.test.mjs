import test from 'node:test';
import assert from 'node:assert/strict';
import {
 buildExtensionSignPlan,
 assertTransferMatchesPlan,
 EXTENSION_SIGN_PURPOSE,
} from '../src/tronlink-cli-extension-plan.mjs';

const TO='TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const OWNER='41'+'ab'.repeat(20);

test('buildExtensionSignPlan binds Owner + transfer for DeviceApproval',()=>{
 const {plan,planHash,nonce,transfer}=buildExtensionSignPlan({
  owner:OWNER,type:'trx',toAddress:TO,amount:'1',now:1_700_000_000_000,
 });
 assert.equal(plan.purpose,EXTENSION_SIGN_PURPOSE);
 assert.equal(plan.kind,'TRONLINK_CLI_EXTENSION_SIGN');
 assert.equal(plan.walletAddress,OWNER);
 assert.equal(plan.transfer.type,'trx');
 assert.equal(typeof planHash,'string');
 assert.equal(typeof nonce,'string');
 assert.equal(transfer.toAddress,TO);
 assert.equal(assertTransferMatchesPlan(plan,{type:'trx',toAddress:TO,amount:'1'}).amount,'1');
 assert.throws(
  ()=>assertTransferMatchesPlan(plan,{type:'trx',toAddress:TO,amount:'9'}),
  (e)=>e&&e.code==='TRANSFER_MISMATCH',
 );
});

test('trc20 requires contract; trx forbids it',()=>{
 assert.throws(
  ()=>buildExtensionSignPlan({owner:OWNER,type:'trc20',toAddress:TO,amount:'1'}),
  (e)=>e&&e.code==='CONTRACT',
 );
 const {plan}=buildExtensionSignPlan({
  owner:OWNER,type:'trc20',toAddress:TO,amount:'1',contract:TO,
 });
 assert.equal(plan.transfer.contract,TO);
 assert.throws(
  ()=>buildExtensionSignPlan({owner:OWNER,type:'trx',toAddress:TO,amount:'1',contract:TO}),
  (e)=>e&&e.code==='TRANSFER_ARGS',
 );
});
