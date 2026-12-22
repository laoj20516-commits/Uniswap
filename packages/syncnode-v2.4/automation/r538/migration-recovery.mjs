/**
 * R5.38 migration recovery — resume after disconnect without re-import / re-init.
 */
import {R538_TERMINAL,applyMigrationEvent,publicMigrationView} from './migration-state-machine.mjs';
import {assertPlanLockIntact} from './migration-plan-lock.mjs';

const reject=(code,message)=>Object.assign(Error(message),{code});

/** Stages that must not re-run once completed (idempotent resume). */
const IDEMPOTENT_DONE=Object.freeze({
 depositCompleted:['DEPOSIT_VERIFIED','OWNER_VERIFIED','VAULT_INITIALIZED','VAULT_READBACK_VERIFIED','AUDIT_COMPLETED','OWNER_KEYVAULT_READY'],
 vaultInitialized:['VAULT_INITIALIZED','VAULT_READBACK_VERIFIED','AUDIT_COMPLETED','OWNER_KEYVAULT_READY'],
});

/**
 * @param {object} [deps]
 * @param {object} [deps.gate] single-approval-gate
 */
export function createMigrationRecovery(deps={}){
 const {gate=null}=deps;

 /**
  * Pause for network/device loss.
  */
 function pause(taskId,detail={}){
  if(!gate)throw reject('GATE_REQUIRED','single-approval-gate required');
  return gate.advance(taskId,'PAUSE',{code:detail.code||'DISCONNECT',...detail});
 }

 /**
  * Resume to last non-paused stage; skip already-completed import/init.
  */
 function resume(taskId,{lock=null}={}){
  if(!gate)throw reject('GATE_REQUIRED','single-approval-gate required');
  const row=gate.get(taskId);
  if(lock)assertPlanLockIntact(lock,snapshot(row.ctx));
  if(R538_TERMINAL.includes(row.ctx.status)){
   return {view:publicMigrationView(row.ctx),skipped:{reason:'terminal'}};
  }
  if(row.ctx.status!=='PAUSED'){
   return {view:publicMigrationView(row.ctx),skipped:{reason:'not_paused'}};
  }
  const view=gate.advance(taskId,'RESUME',{});
  return {
   view,
   skipped:{
    reimport:IDEMPOTENT_DONE.depositCompleted.includes(view.status),
    reinitialize:IDEMPOTENT_DONE.vaultInitialized.includes(view.status)||row.ctx.vaultInitialized===true,
   },
  };
 }

 /**
  * Guard: refuse duplicate deposit / vault init when already done.
  */
 function assertNotDuplicate(ctx,{action}){
  if(action==='DEPOSIT'&&(ctx.depositCompleted||IDEMPOTENT_DONE.depositCompleted.includes(ctx.status))){
   throw reject('DEPOSIT_REPLAY','deposit already completed — recovery must not re-import');
  }
  if(action==='VAULT_INIT'&&(ctx.vaultInitialized||IDEMPOTENT_DONE.vaultInitialized.includes(ctx.status))){
   throw reject('VAULT_REPLAY','vault already initialized — recovery must not re-init');
  }
  return true;
 }

 return {pause,resume,assertNotDuplicate};
}

function snapshot(ctx){
 return {
  taskId:ctx.taskId,
  planHash:ctx.planHash,
  nonce:ctx.nonce,
  ownerAddress:ctx.ownerAddress,
  importMode:ctx.importMode,
  allowedOperations:ctx.allowedOperations,
  expiresAt:ctx.expiresAt,
 };
}

export {applyMigrationEvent};
