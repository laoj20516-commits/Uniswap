/**
 * R5.37 full migration state machine (event-driven; never hand-set).
 * Holder retains official TronLink auth/export confirm; automation does the rest.
 */
import {randomUUID} from 'node:crypto';

export const HANDOFF_STATES=Object.freeze([
 'MIGRATION_CREATED',
 'DEVICE_AUTHORIZED',
 'OWNER_VERIFIED',
 'TRONLINK_LAUNCHED',
 'EXPORT_PAGE_READY',
 'OWNER_EXPORT_CONFIRMED',
 'V3_RECEIVED',
 'V3_VALIDATED',
 'ECDH_DEPOSIT_COMPLETE',
 'DEPOSIT_VERIFIED',
 'OWNER_ADDRESS_VERIFIED',
 'INITIALIZE_ONLY_COMPLETE',
 'OWNER_KEYVAULT_INITIALIZED',
 'OWNER_KEYVAULT_READY',
 'FAILED',
]);

/** @deprecated aliases kept for evidence/docs */
export const NAV_ONLY_COMPLETE='EXPORT_PAGE_READY';
export const V3_CLIPBOARD_CAPTURED='V3_RECEIVED';
export const V3_ENVELOPE_ENCRYPTED='ECDH_DEPOSIT_COMPLETE';

const TRANSITIONS=Object.freeze({
 MIGRATION_CREATED:{DEVICE_AUTHORIZED:'DEVICE_AUTHORIZED'},
 DEVICE_AUTHORIZED:{OWNER_VERIFIED:'OWNER_VERIFIED'},
 OWNER_VERIFIED:{TRONLINK_LAUNCHED:'TRONLINK_LAUNCHED'},
 TRONLINK_LAUNCHED:{EXPORT_PAGE_READY:'EXPORT_PAGE_READY'},
 EXPORT_PAGE_READY:{OWNER_EXPORT_CONFIRMED:'OWNER_EXPORT_CONFIRMED'},
 OWNER_EXPORT_CONFIRMED:{V3_RECEIVED:'V3_RECEIVED'},
 V3_RECEIVED:{V3_VALIDATED:'V3_VALIDATED'},
 V3_VALIDATED:{ECDH_DEPOSIT_COMPLETE:'ECDH_DEPOSIT_COMPLETE'},
 ECDH_DEPOSIT_COMPLETE:{DEPOSIT_VERIFIED:'DEPOSIT_VERIFIED'},
 DEPOSIT_VERIFIED:{OWNER_ADDRESS_VERIFIED:'OWNER_ADDRESS_VERIFIED'},
 OWNER_ADDRESS_VERIFIED:{INITIALIZE_ONLY_COMPLETE:'INITIALIZE_ONLY_COMPLETE'},
 INITIALIZE_ONLY_COMPLETE:{OWNER_KEYVAULT_INITIALIZED:'OWNER_KEYVAULT_INITIALIZED'},
 OWNER_KEYVAULT_INITIALIZED:{OWNER_KEYVAULT_READY:'OWNER_KEYVAULT_READY'},
});

/**
 * @param {object} [seed]
 */
export function createHandoffTask(seed={}){
 const ttlMs=typeof seed.ttlMs==='number'?seed.ttlMs:1_800_000;
 const now=typeof seed.now==='number'?seed.now:Date.now();
 return {
  taskId:seed.taskId||randomUUID(),
  status:'MIGRATION_CREATED',
  deviceId:seed.deviceId??null,
  ownerBase58:seed.ownerBase58??null,
  ownerHex41:seed.ownerHex41??null,
  planHash:seed.planHash??null,
  nonce:seed.nonce??randomUUID(),
  expiresAt:seed.expiresAt??(now+ttlMs),
  importMode:seed.importMode??null,
  allowedOperations:Array.isArray(seed.allowedOperations)?Object.freeze([...seed.allowedOperations]):null,
  wdaBundleId:seed.wdaBundleId??null,
  clipboardTransport:seed.clipboardTransport??null,
  ownerApproved:seed.ownerApproved===true,
  exportConfirmed:false,
  digests:{},
  events:[{event:'MIGRATION_CREATED',at:new Date(now).toISOString(),detail:{}}],
  failure:null,
 };
}

/** Desensitized stage for PWA progress (same task — no parallel machine). */
export function deriveHandoffStage(task){
 if(!task)return null;
 const s=task.status;
 if(s==='OWNER_KEYVAULT_READY')return 'OWNER_KEYVAULT_READY';
 if(s==='OWNER_KEYVAULT_INITIALIZED')return 'VAULT_READBACK';
 if(s==='INITIALIZE_ONLY_COMPLETE')return 'INITIALIZING';
 if(s==='OWNER_ADDRESS_VERIFIED')return 'AWAITING_DEVICE_APPROVAL';
 if(['DEPOSIT_VERIFIED','ECDH_DEPOSIT_COMPLETE'].includes(s))return 'DEPOSIT_VERIFIED';
 if(['V3_VALIDATED','V3_RECEIVED'].includes(s))return 'KEY_RECEIVED';
 if(s==='OWNER_EXPORT_CONFIRMED')return 'HOLDER_EXPORTING';
 if(s==='EXPORT_PAGE_READY')return 'AWAITING_HOLDER_AUTH';
 if(s==='TRONLINK_LAUNCHED'||s==='OWNER_VERIFIED')return 'DEVICE_NAVIGATION';
 if(s==='DEVICE_AUTHORIZED'||s==='MIGRATION_CREATED')return 'PLAN_LOCKED';
 if(s==='FAILED')return 'FAILED';
 return s;
}

/**
 * @param {object} task
 * @param {string} event
 * @param {object} [detail] desensitized only
 */
export function applyEvent(task,event,detail={}){
 if(!task||typeof task!=='object')throw Object.assign(Error('Invalid handoff task'),{code:'HANDOFF_TASK'});
 if(task.status==='FAILED'||task.status==='OWNER_KEYVAULT_READY'){
  throw Object.assign(Error(`Task terminal: ${task.status}`),{code:'HANDOFF_TERMINAL'});
 }
 // Legacy event names → canonical
 const map={
  NAV_REACHED_EXPORT_SCREEN:'EXPORT_PAGE_READY',
  EXPORT_COPY_CONFIRMED:'V3_RECEIVED', // copy confirmed is implied at receive gate; prefer explicit V3_RECEIVED after capture
  V3_CLIPBOARD_CAPTURED:'V3_RECEIVED',
  V3_ENVELOPE_ENCRYPTED:'ECDH_DEPOSIT_COMPLETE',
 };
 const ev=map[event]||event;

 if(ev==='FAIL'){
  task.status='FAILED';
  task.failure={code:detail.code||'FAIL',at:new Date().toISOString()};
  task.events.push({event:'FAIL',at:new Date().toISOString(),detail:{code:detail.code||'FAIL'}});
  return task;
 }

 // Special: from OWNER_EXPORT_CONFIRMED, EXPORT_COPY_CONFIRMED only arms gate (does not change status)
 if(event==='EXPORT_COPY_CONFIRMED'&&task.status==='OWNER_EXPORT_CONFIRMED'){
  task.exportConfirmed=true;
  task.ownerApproved=true;
  task.events.push({event:'EXPORT_COPY_CONFIRMED',at:new Date().toISOString(),detail:sanitizeDetail(detail)});
  return task;
 }

 const next=TRANSITIONS[task.status]?.[ev];
 if(!next)throw Object.assign(Error(`Illegal transition ${task.status} + ${event}`),{code:'HANDOFF_TRANSITION'});

 if(ev==='OWNER_EXPORT_CONFIRMED'){
  task.exportConfirmed=true;
  task.ownerApproved=true;
 }
 if(ev==='DEVICE_AUTHORIZED'&&detail.deviceId)task.deviceId=detail.deviceId;
 if(ev==='OWNER_VERIFIED'){
  if(detail.ownerBase58)task.ownerBase58=detail.ownerBase58;
  if(detail.ownerHex41)task.ownerHex41=detail.ownerHex41;
 }
 if(detail.digestPrefix&&typeof detail.digestPrefix==='string'){
  task.digests[ev]=detail.digestPrefix;
 }
 if(detail.transport)task.clipboardTransport=detail.transport;

 task.status=next;
 task.events.push({event:ev,at:new Date().toISOString(),detail:sanitizeDetail(detail)});
 return task;
}

function sanitizeDetail(detail){
 if(!detail||typeof detail!=='object')return {};
 const out={};
 for(const [k,v] of Object.entries(detail)){
  if(/password|keystore|clipboard|raw|v3|private/i.test(k))continue;
  if(typeof v==='string'&&v.length>200)out[k]=`${v.slice(0,32)}…`;
  else if(typeof v==='string'||typeof v==='number'||typeof v==='boolean'||v===null)out[k]=v;
 }
 return out;
}

export function assertNotExpired(task,now=Date.now()){
 if(typeof task.expiresAt==='number'&&task.expiresAt<=now){
  throw Object.assign(Error('Handoff task expired'),{code:'HANDOFF_EXPIRED'});
 }
}

export function publicTaskView(task){
 if(!task)return null;
 const stage=deriveHandoffStage(task);
 return {
  taskId:task.taskId,
  status:task.status,
  stage,
  deviceId:task.deviceId,
  ownerBase58:task.ownerBase58,
  ownerHex41:task.ownerHex41?`${task.ownerHex41.slice(0,6)}…`:null,
  planHash:task.planHash,
  nonce:task.nonce,
  expiresAt:task.expiresAt,
  importMode:task.importMode||null,
  allowedOperations:task.allowedOperations||null,
  planLocked:Boolean(task.planHash&&task.importMode),
  clipboardTransport:task.clipboardTransport,
  exportConfirmed:task.exportConfirmed===true,
  digests:task.digests,
  events:task.events,
  failure:task.failure,
  NAV_ONLY_COMPLETE:['EXPORT_PAGE_READY','OWNER_EXPORT_CONFIRMED','V3_RECEIVED','V3_VALIDATED','ECDH_DEPOSIT_COMPLETE','DEPOSIT_VERIFIED','OWNER_ADDRESS_VERIFIED','INITIALIZE_ONLY_COMPLETE','OWNER_KEYVAULT_INITIALIZED','OWNER_KEYVAULT_READY'].includes(task.status),
  /** Hybrid UI flags (map to existing states — do not invent parallel machines). */
  APPIUM_NAV_PENDING:task.status==='OWNER_VERIFIED'||task.status==='TRONLINK_LAUNCHED',
  AWAITING_HOLDER_CONFIRMATION:task.status==='EXPORT_PAGE_READY',
  AWAITING_HOLDER_AUTH:task.status==='EXPORT_PAGE_READY',
  V3_CLIPBOARD_IMPORTED:['V3_RECEIVED','V3_VALIDATED','ECDH_DEPOSIT_COMPLETE','DEPOSIT_VERIFIED','OWNER_ADDRESS_VERIFIED','INITIALIZE_ONLY_COMPLETE','OWNER_KEYVAULT_INITIALIZED','OWNER_KEYVAULT_READY'].includes(task.status),
  V3_RECEIVED:['V3_RECEIVED','V3_VALIDATED','ECDH_DEPOSIT_COMPLETE','DEPOSIT_VERIFIED','OWNER_ADDRESS_VERIFIED','INITIALIZE_ONLY_COMPLETE','OWNER_KEYVAULT_INITIALIZED','OWNER_KEYVAULT_READY'].includes(task.status),
  OWNER_KEYVAULT_READY:task.status==='OWNER_KEYVAULT_READY',
 };
}
