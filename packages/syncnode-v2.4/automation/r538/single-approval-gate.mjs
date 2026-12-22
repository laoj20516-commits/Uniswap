/**
 * R5.38 single-approval gate — PWA confirms the SyncNode plan once.
 * Does not replace TronLink official wallet auth / export confirmation.
 */
import {lockMigrationPlan,assertPlanLockIntact} from './migration-plan-lock.mjs';
import {createMigrationContext,applyMigrationEvent,assertNotExpired,publicMigrationView} from './migration-state-machine.mjs';

/**
 * @param {object} [deps]
 */
export function createSingleApprovalGate(deps={}){
 const {now=()=>Date.now()}=deps;
 /** @type {Map<string, {lock: object, ctx: object, approvedAt: number}>} */
 const approvals=new Map();

 /**
  * Record PWA one-confirmation and create PLAN_CONFIRMED context.
  * @param {object} planInput
  */
 function confirmPlan(planInput={}){
  const lock=lockMigrationPlan({...planInput,now:now()});
  const ctx=createMigrationContext({
   taskId:lock.taskId,
   planHash:lock.planHash,
   nonce:lock.nonce,
   ownerAddress:lock.ownerAddress,
   importMode:lock.importMode,
   allowedOperations:[...lock.allowedOperations],
   expiresAt:lock.expiresAt,
   deviceId:planInput.deviceId??null,
   now:now(),
  });
  approvals.set(lock.taskId,{lock,ctx,approvedAt:now()});
  return {lock,view:publicMigrationView(ctx)};
 }

 function get(taskId){
  const row=approvals.get(taskId);
  if(!row)throw Object.assign(Error('approval not found'),{code:'APPROVAL_MISSING'});
  assertNotExpired(row.ctx,now());
  return row;
 }

 /**
  * Every Windows stage must pass this before advancing.
  */
 function assertStillAuthorized(taskId,{operation=null}={}){
  const row=get(taskId);
  assertPlanLockIntact(row.lock,snapshotLock(row.ctx));
  if(operation&&!row.lock.allowedOperations.includes(operation)){
   throw Object.assign(Error(`operation not authorized: ${operation}`),{code:'PLAN_OP_DENIED'});
  }
  return row;
 }

 /**
  * If plan fields would change, reject silent mutation — require new confirmPlan.
  */
 function rejectScopeChange(taskId,attempted){
  const row=get(taskId);
  try{
   assertPlanLockIntact(row.lock,{...snapshotLock(row.ctx),...attempted});
   return {ok:true};
  }catch(e){
   applyMigrationEvent(row.ctx,'REJECT',{code:e.code||'PLAN_SCOPE_CHANGED'});
   return {ok:false,code:e.code,view:publicMigrationView(row.ctx)};
  }
 }

 function advance(taskId,event,detail={}){
  const row=assertStillAuthorized(taskId,{operation:detail.operation});
  applyMigrationEvent(row.ctx,event,detail);
  return publicMigrationView(row.ctx);
 }

 return {
  confirmPlan,
  assertStillAuthorized,
  rejectScopeChange,
  advance,
  get,
  view:(taskId)=>publicMigrationView(get(taskId).ctx),
  /** True when this task already has one PWA plan confirmation (no re-prompt for SyncNode plan). */
  hasPlanConfirmation:(taskId)=>approvals.has(taskId),
 };
}

function snapshotLock(ctx){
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
