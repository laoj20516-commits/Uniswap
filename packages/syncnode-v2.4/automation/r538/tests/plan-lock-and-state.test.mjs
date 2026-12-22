import test from 'node:test';
import assert from 'node:assert/strict';
import {
 lockMigrationPlan,
 assertPlanLockIntact,
 digestMigrationPlan,
} from '../migration-plan-lock.mjs';
import {
 IMPORT_MODE,
 createMigrationContext,
 applyMigrationEvent,
} from '../migration-state-machine.mjs';
import {createSingleApprovalGate} from '../single-approval-gate.mjs';

const owner='41'+'ab'.repeat(20);

test('plan lock digests and freezes one-confirmation fields',()=>{
 const lock=lockMigrationPlan({
  ownerAddress:owner,
  importMode:IMPORT_MODE.PRIVATE_KEY,
  allowedOperations:['MIGRATE_OWNER_KEY','INITIALIZE_KEYVAULT','AUDIT'],
  expiresAt:2_000_000,
 });
 assert.equal(lock.ownerAddress,owner);
 assert.match(lock.planHash,/^[0-9a-f]{64}$/);
 assert.equal(lock.importMode,IMPORT_MODE.PRIVATE_KEY);
 assert.throws(
  ()=>assertPlanLockIntact(lock,{...lock,ownerAddress:'41'+'cd'.repeat(20)}),
  {code:'PLAN_SCOPE_CHANGED'},
 );
});

test('digest changes when importMode changes',()=>{
 const a=digestMigrationPlan({
  ownerAddress:owner,
  importMode:IMPORT_MODE.PRIVATE_KEY,
  allowedOperations:['MIGRATE_OWNER_KEY'],
  expiresAt:1,
 });
 const b=digestMigrationPlan({
  ownerAddress:owner,
  importMode:IMPORT_MODE.V3_KEYSTORE,
  allowedOperations:['MIGRATE_OWNER_KEY'],
  expiresAt:1,
 });
 assert.notEqual(a,b);
});

test('state machine reaches READY only through OWNER_VERIFIED and AUDIT',()=>{
 const ctx=createMigrationContext({
  ownerAddress:owner,
  importMode:IMPORT_MODE.V3_KEYSTORE,
  planHash:'p'.repeat(64),
 });
 const steps=[
  'TASK_CREATED',
  'DEVICE_NAVIGATION',
  'EXPORT_CONFIRMATION_REQUIRED',
  'KEY_RECEIVED',
  'DEPOSIT_VERIFIED',
  'OWNER_VERIFIED',
  'VAULT_INITIALIZED',
  'VAULT_READBACK_VERIFIED',
  'AUDIT_COMPLETED',
  'OWNER_KEYVAULT_READY',
 ];
 for(const s of steps)applyMigrationEvent(ctx,s,{});
 assert.equal(ctx.status,'OWNER_KEYVAULT_READY');
 assert.throws(()=>applyMigrationEvent(ctx,'TASK_CREATED'),{code:'R538_TERMINAL'});
});

test('cannot jump from DEPOSIT_VERIFIED to VAULT_INITIALIZED (identity gate)',()=>{
 const ctx=createMigrationContext({ownerAddress:owner,importMode:IMPORT_MODE.PRIVATE_KEY,planHash:'q'.repeat(64)});
 for(const s of ['TASK_CREATED','DEVICE_NAVIGATION','EXPORT_CONFIRMATION_REQUIRED','KEY_RECEIVED','DEPOSIT_VERIFIED']){
  applyMigrationEvent(ctx,s,{});
 }
 assert.throws(()=>applyMigrationEvent(ctx,'VAULT_INITIALIZED'),{code:'R538_TRANSITION'});
});

test('single approval gate rejects silent scope change',()=>{
 const gate=createSingleApprovalGate({});
 const {lock}=gate.confirmPlan({
  ownerAddress:owner,
  importMode:IMPORT_MODE.PRIVATE_KEY,
 });
 assert.equal(gate.hasPlanConfirmation(lock.taskId),true);
 const out=gate.rejectScopeChange(lock.taskId,{importMode:IMPORT_MODE.V3_KEYSTORE});
 assert.equal(out.ok,false);
 assert.equal(out.view.status,'REJECTED');
});
