/**
 * R5.38 unified migration state machine (event-driven; never hand-set status).
 * Extends V2.5 workflow orchestration — does not replace Deposit / KeyVault.
 */
import {randomUUID} from 'node:crypto';

export const R538_STATES=Object.freeze([
 'PLAN_CONFIRMED',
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
 'PAUSED',
 'REJECTED',
 'FAILED',
]);

export const R538_TERMINAL=Object.freeze([
 'OWNER_KEYVAULT_READY',
 'REJECTED',
 'FAILED',
]);

export const IMPORT_MODE=Object.freeze({
 PRIVATE_KEY:'PRIVATE_KEY',
 V3_KEYSTORE:'V3_KEYSTORE',
});

const TRANSITIONS=Object.freeze({
 PLAN_CONFIRMED:{TASK_CREATED:'TASK_CREATED',REJECTED:'REJECTED',FAILED:'FAILED',PAUSED:'PAUSED'},
 TASK_CREATED:{DEVICE_NAVIGATION:'DEVICE_NAVIGATION',REJECTED:'REJECTED',FAILED:'FAILED',PAUSED:'PAUSED'},
 DEVICE_NAVIGATION:{EXPORT_CONFIRMATION_REQUIRED:'EXPORT_CONFIRMATION_REQUIRED',REJECTED:'REJECTED',FAILED:'FAILED',PAUSED:'PAUSED'},
 EXPORT_CONFIRMATION_REQUIRED:{KEY_RECEIVED:'KEY_RECEIVED',REJECTED:'REJECTED',FAILED:'FAILED',PAUSED:'PAUSED'},
 KEY_RECEIVED:{DEPOSIT_VERIFIED:'DEPOSIT_VERIFIED',REJECTED:'REJECTED',FAILED:'FAILED',PAUSED:'PAUSED'},
 DEPOSIT_VERIFIED:{OWNER_VERIFIED:'OWNER_VERIFIED',REJECTED:'REJECTED',FAILED:'FAILED',PAUSED:'PAUSED'},
 OWNER_VERIFIED:{VAULT_INITIALIZED:'VAULT_INITIALIZED',REJECTED:'REJECTED',FAILED:'FAILED',PAUSED:'PAUSED'},
 VAULT_INITIALIZED:{VAULT_READBACK_VERIFIED:'VAULT_READBACK_VERIFIED',REJECTED:'REJECTED',FAILED:'FAILED',PAUSED:'PAUSED'},
 VAULT_READBACK_VERIFIED:{AUDIT_COMPLETED:'AUDIT_COMPLETED',REJECTED:'REJECTED',FAILED:'FAILED',PAUSED:'PAUSED'},
 AUDIT_COMPLETED:{OWNER_KEYVAULT_READY:'OWNER_KEYVAULT_READY',REJECTED:'REJECTED',FAILED:'FAILED',PAUSED:'PAUSED'},
 PAUSED:{
  DEVICE_NAVIGATION:'DEVICE_NAVIGATION',
  EXPORT_CONFIRMATION_REQUIRED:'EXPORT_CONFIRMATION_REQUIRED',
  KEY_RECEIVED:'KEY_RECEIVED',
  DEPOSIT_VERIFIED:'DEPOSIT_VERIFIED',
  OWNER_VERIFIED:'OWNER_VERIFIED',
  VAULT_INITIALIZED:'VAULT_INITIALIZED',
  VAULT_READBACK_VERIFIED:'VAULT_READBACK_VERIFIED',
  AUDIT_COMPLETED:'AUDIT_COMPLETED',
  REJECTED:'REJECTED',
  FAILED:'FAILED',
 },
});

/**
 * @param {object} [seed]
 */
export function createMigrationContext(seed={}){
 const ttlMs=typeof seed.ttlMs==='number'?seed.ttlMs:1_800_000;
 const now=typeof seed.now==='number'?seed.now:Date.now();
 const importMode=seed.importMode===IMPORT_MODE.PRIVATE_KEY
  ?IMPORT_MODE.PRIVATE_KEY
  :IMPORT_MODE.V3_KEYSTORE;
 return {
  taskId:seed.taskId||randomUUID(),
  status:'PLAN_CONFIRMED',
  planHash:seed.planHash??null,
  nonce:seed.nonce||randomUUID(),
  ownerAddress:seed.ownerAddress??null,
  importMode,
  allowedOperations:Object.freeze([...(seed.allowedOperations||['MIGRATE_OWNER_KEY','INITIALIZE_KEYVAULT','AUDIT'])]),
  expiresAt:seed.expiresAt??(now+ttlMs),
  deviceId:seed.deviceId??null,
  pauseResumeTo:null,
  digests:{},
  events:[{event:'PLAN_CONFIRMED',at:new Date(now).toISOString(),detail:{}}],
  failure:null,
  vaultInitialized:false,
  depositCompleted:false,
  auditPath:null,
 };
}

/**
 * @param {object} ctx
 * @param {string} event next state name or FAIL/REJECT/PAUSE/RESUME
 * @param {object} [detail]
 */
export function applyMigrationEvent(ctx,event,detail={}){
 if(!ctx||typeof ctx!=='object'){
  throw Object.assign(Error('Invalid R5.38 context'),{code:'R538_CONTEXT'});
 }
 if(R538_TERMINAL.includes(ctx.status)&&event!=='FAIL'){
  throw Object.assign(Error(`Task terminal: ${ctx.status}`),{code:'R538_TERMINAL'});
 }

 if(event==='FAIL'){
  ctx.status='FAILED';
  ctx.failure={code:detail.code||'FAIL',at:new Date().toISOString()};
  ctx.events.push({event:'FAIL',at:new Date().toISOString(),detail:sanitize(detail)});
  return ctx;
 }
 if(event==='REJECT'){
  ctx.status='REJECTED';
  ctx.failure={code:detail.code||'REJECTED',at:new Date().toISOString()};
  ctx.events.push({event:'REJECT',at:new Date().toISOString(),detail:sanitize(detail)});
  return ctx;
 }
 if(event==='PAUSE'){
  if(ctx.status==='PAUSED'||R538_TERMINAL.includes(ctx.status)){
   throw Object.assign(Error(`Cannot pause from ${ctx.status}`),{code:'R538_TRANSITION'});
  }
  ctx.pauseResumeTo=ctx.status;
  ctx.status='PAUSED';
  ctx.events.push({event:'PAUSE',at:new Date().toISOString(),detail:sanitize(detail)});
  return ctx;
 }
 if(event==='RESUME'){
  if(ctx.status!=='PAUSED'||!ctx.pauseResumeTo){
   throw Object.assign(Error('Not paused'),{code:'R538_TRANSITION'});
  }
  const resumeTo=detail.resumeTo||ctx.pauseResumeTo;
  const next=TRANSITIONS.PAUSED?.[resumeTo];
  if(!next)throw Object.assign(Error(`Illegal resume to ${resumeTo}`),{code:'R538_TRANSITION'});
  ctx.status=next;
  ctx.pauseResumeTo=null;
  ctx.events.push({event:'RESUME',at:new Date().toISOString(),detail:sanitize({...detail,resumeTo:next})});
  return ctx;
 }

 const next=TRANSITIONS[ctx.status]?.[event];
 if(!next){
  throw Object.assign(Error(`Illegal transition ${ctx.status} + ${event}`),{code:'R538_TRANSITION'});
 }

 // Identity gate: must not skip OWNER_VERIFIED into vault/ready.
 if(next==='VAULT_INITIALIZED'&&ctx.status!=='OWNER_VERIFIED'){
  throw Object.assign(Error('OWNER_VERIFIED required before vault'),{code:'R538_IDENTITY_GATE'});
 }
 if(next==='OWNER_KEYVAULT_READY'&&ctx.status!=='AUDIT_COMPLETED'){
  throw Object.assign(Error('AUDIT_COMPLETED required before READY'),{code:'R538_IDENTITY_GATE'});
 }

 if(detail.digestPrefix&&typeof detail.digestPrefix==='string'){
  ctx.digests[event]=detail.digestPrefix;
 }
 if(event==='DEPOSIT_VERIFIED')ctx.depositCompleted=true;
 if(event==='VAULT_INITIALIZED')ctx.vaultInitialized=true;
 if(event==='AUDIT_COMPLETED'&&detail.auditPath)ctx.auditPath=detail.auditPath;

 ctx.status=next;
 ctx.events.push({event,at:new Date().toISOString(),detail:sanitize(detail)});
 return ctx;
}

export function assertNotExpired(ctx,now=Date.now()){
 if(typeof ctx.expiresAt==='number'&&ctx.expiresAt<=now){
  throw Object.assign(Error('R5.38 task expired'),{code:'R538_EXPIRED'});
 }
}

export function publicMigrationView(ctx){
 if(!ctx)return null;
 return {
  taskId:ctx.taskId,
  status:ctx.status,
  planHash:ctx.planHash,
  nonce:ctx.nonce,
  ownerAddress:ctx.ownerAddress,
  importMode:ctx.importMode,
  allowedOperations:ctx.allowedOperations,
  expiresAt:ctx.expiresAt,
  deviceId:ctx.deviceId,
  digests:ctx.digests,
  events:ctx.events,
  failure:ctx.failure,
  vaultInitialized:ctx.vaultInitialized===true,
  depositCompleted:ctx.depositCompleted===true,
  auditPath:ctx.auditPath,
  OWNER_KEYVAULT_READY:ctx.status==='OWNER_KEYVAULT_READY',
  awaitingHolderExport:ctx.status==='EXPORT_CONFIRMATION_REQUIRED',
 };
}

function sanitize(detail){
 if(!detail||typeof detail!=='object')return {};
 const out={};
 for(const [k,v] of Object.entries(detail)){
  if(/password|keystore|clipboard|raw|v3|private|secret|mnemonic/i.test(k))continue;
  if(typeof v==='string'&&v.length>200)out[k]=`${v.slice(0,32)}…`;
  else if(typeof v==='string'||typeof v==='number'||typeof v==='boolean'||v===null)out[k]=v;
 }
 return out;
}
