import { createHash, randomUUID } from 'node:crypto';
export const OWNER_A='TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
export const hashPlan = plan => createHash('sha256').update(JSON.stringify(plan)).digest('hex');
export function requireAuthorization(a, plan, now=Date.now()) {
  if(!a || a.approved!==true) throw Error('AUTH_REQUIRED');
  if(a.owner!==plan.owner || a.deviceId!==plan.deviceId) throw Error('IDENTITY_MISMATCH');
  if(a.planHash!==hashPlan(plan)) throw Error('PLAN_MISMATCH');
  if(!a.nonce || !Number.isFinite(a.expiresAt) || a.expiresAt<=now) throw Error('AUTH_EXPIRED');
  if(a.deviceProofVerified!==true) throw Error('DEVICE_PROOF_REQUIRED');
  return true;
}
export function requireMigration(m, owner) {
  if(!m || m.status!=='MIGRATION_READY' || m.owner!==owner || m.addressVerified!==true || m.ownerProofVerified!==true || m.vaultReadbackVerified!==true) throw Error('MIGRATION_NOT_VERIFIED');
  return true;
}
export class MemoryExecutionLedger {
  #items=new Map();
  begin(key){if(this.#items.has(key))throw Error('DUPLICATE_EXECUTION');this.#items.set(key,{state:'RESERVED',at:Date.now()});}
  finish(key,result){if(this.#items.get(key)?.state!=='RESERVED')throw Error('INVALID_STATE');this.#items.set(key,{state:'DONE',result});}
  get(key){return this.#items.get(key);}
}
export function newPlan({owner=OWNER_A,deviceId,kind,recipient,amountSun,permissionId=3}) {
  if(!deviceId || !['READ_ONLY','TRX_TRANSFER','PERMISSION_UPDATE'].includes(kind))throw Error('INVALID_PLAN');
  if(kind==='TRX_TRANSFER' && (!recipient || !Number.isSafeInteger(amountSun)||amountSun<=0))throw Error('INVALID_TRANSFER');
  return {id:randomUUID(),owner,deviceId,kind,recipient:recipient??null,amountSun:amountSun??null,permissionId};
}
export async function executeApproved({plan,authorization,migration,ledger,adapter,allowBroadcast=false}) {
  requireAuthorization(authorization,plan);requireMigration(migration,plan.owner);
  const key=`${plan.owner}:${authorization.nonce}:${plan.id}`;
  ledger.begin(key);
  if(plan.kind==='READ_ONLY') {const result=await adapter.readAccount(plan.owner);ledger.finish(key,{status:'READ_ONLY'});return result;}
  if(!allowBroadcast) return {status:'BLOCKED_BROADCAST_DISABLED',key};
  // Real execution deliberately requires an injected, separately approved signer adapter.
  if(!adapter.executeWithApprovedSigner)throw Error('SIGNER_NOT_CONFIGURED');
  const result=await adapter.executeWithApprovedSigner(plan,authorization);
  ledger.finish(key,{status:'SUBMITTED',txID:result.txID});return result;
}
