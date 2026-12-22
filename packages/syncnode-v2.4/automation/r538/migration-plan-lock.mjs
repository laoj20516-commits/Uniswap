/**
 * R5.38 plan lock — freezes one-confirmation authorization scope.
 * Any change to locked fields requires a new PWA approval (new planHash/nonce).
 */
import {createHash,randomUUID} from 'node:crypto';
import {IMPORT_MODE} from './migration-state-machine.mjs';

export const PLAN_LOCK_FIELDS=Object.freeze([
 'taskId',
 'planHash',
 'nonce',
 'ownerAddress',
 'importMode',
 'allowedOperations',
 'expiresAt',
]);

/**
 * @param {object} plan
 */
export function digestMigrationPlan(plan){
 const canonical={
  ownerAddress:normalizeOwner(plan.ownerAddress),
  importMode:plan.importMode,
  allowedOperations:[...(plan.allowedOperations||[])].map(String).sort(),
  expiresAt:plan.expiresAt,
  targetWalletLabel:plan.targetWalletLabel??null,
  scopeNote:plan.scopeNote??null,
 };
 return createHash('sha256').update(JSON.stringify(canonical),'utf8').digest('hex');
}

/**
 * Build a locked plan after PWA one-confirmation.
 * @param {object} input
 */
export function lockMigrationPlan(input={}){
 const now=typeof input.now==='number'?input.now:Date.now();
 const ttlMs=typeof input.ttlMs==='number'?input.ttlMs:1_800_000;
 const importMode=input.importMode===IMPORT_MODE.PRIVATE_KEY
  ?IMPORT_MODE.PRIVATE_KEY
  :input.importMode===IMPORT_MODE.V3_KEYSTORE
   ?IMPORT_MODE.V3_KEYSTORE
   :null;
 if(!importMode){
  throw Object.assign(Error('importMode required (PRIVATE_KEY|V3_KEYSTORE)'),{code:'PLAN_IMPORT_MODE'});
 }
 const ownerAddress=normalizeOwner(input.ownerAddress);
 if(!ownerAddress){
  throw Object.assign(Error('ownerAddress (wallet A) required'),{code:'PLAN_OWNER'});
 }
 const allowedOperations=freezeOps(input.allowedOperations);
 const expiresAt=typeof input.expiresAt==='number'?input.expiresAt:now+ttlMs;
 const taskId=input.taskId||randomUUID();
 const nonce=input.nonce||randomUUID();
 const draft={
  ownerAddress,
  importMode,
  allowedOperations,
  expiresAt,
  targetWalletLabel:input.targetWalletLabel??null,
  scopeNote:input.scopeNote??null,
 };
 const planHash=input.planHash||digestMigrationPlan(draft);
 const lock=Object.freeze({
  taskId,
  planHash,
  nonce,
  ownerAddress,
  importMode,
  allowedOperations,
  expiresAt,
 });
 return lock;
}

/**
 * Assert live context still matches the frozen lock (call before every stage).
 * @param {object} lock
 * @param {object} live
 */
export function assertPlanLockIntact(lock,live){
 if(!lock||!live){
  throw Object.assign(Error('plan lock missing'),{code:'PLAN_LOCK_MISSING'});
 }
 for(const field of PLAN_LOCK_FIELDS){
  if(field==='allowedOperations'){
   const a=[...(lock.allowedOperations||[])].map(String).sort().join(',');
   const b=[...(live.allowedOperations||[])].map(String).sort().join(',');
   if(a!==b){
    throw Object.assign(Error('allowedOperations changed — re-approve plan'),{code:'PLAN_SCOPE_CHANGED',field});
   }
   continue;
  }
  if(lock[field]!==live[field]){
   throw Object.assign(Error(`${field} changed — re-approve plan`),{code:'PLAN_SCOPE_CHANGED',field});
  }
 }
 return true;
}

/**
 * @param {object} lock
 * @param {string} operation
 */
export function assertOperationAllowed(lock,operation){
 if(!lock?.allowedOperations?.includes(operation)){
  throw Object.assign(Error(`operation not authorized: ${operation}`),{code:'PLAN_OP_DENIED',operation});
 }
 return true;
}

export function normalizeOwner(addr){
 if(typeof addr!=='string')return null;
 const s=addr.trim();
 if(/^41[0-9a-fA-F]{40}$/.test(s))return s.toLowerCase();
 if(/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(s))return s; // base58 kept as-is; adapters normalize via hexAddress
 return null;
}

function freezeOps(ops){
 const list=Array.isArray(ops)&&ops.length
  ?ops.map(String)
  :['MIGRATE_OWNER_KEY','INITIALIZE_KEYVAULT','AUDIT'];
 return Object.freeze([...new Set(list)]);
}
