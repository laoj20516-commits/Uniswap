import test from 'node:test';import assert from 'node:assert/strict';import {operationsFor,makePlan,validatePlan,validateTransfer,hashPlan} from '../src/core.mjs';
test('31 bitmap',()=>assert.equal(operationsFor([31]),'0000008000000000000000000000000000000000000000000000000000000000'));
test('stable plan hashing',()=>assert.equal(hashPlan({a:1,b:2}),hashPlan({b:2,a:1})));
const params={signer:'TSIGNER',usdtContract:'TUSDT',recipient:'TRECEIVER',maxAmountBaseUnits:'1000',expiresAt:Date.now()+60000};
test('valid plan and transfer',()=>{const p=makePlan(params);assert.equal(validatePlan(p),true);assert.equal(validateTransfer(p,{owner:p.owner,permissionId:3,contractType:31,contractAddress:p.usdtContract,recipient:p.recipient,amountBaseUnits:'999'}),true)});
test('tampered plan rejected',()=>{const p=makePlan(params);assert.throws(()=>validatePlan({...p,recipient:'ATTACKER'}),/PLAN_REJECTED/)});
test('over limit rejected',()=>{const p=makePlan(params);assert.throws(()=>validateTransfer(p,{owner:p.owner,permissionId:3,contractType:31,contractAddress:p.usdtContract,recipient:p.recipient,amountBaseUnits:'1001'}),/TRANSFER_REJECTED/)});
test('expired rejected',()=>{const p=makePlan(params);assert.throws(()=>validatePlan(p,p.expiresAt),/PLAN_REJECTED/)});
