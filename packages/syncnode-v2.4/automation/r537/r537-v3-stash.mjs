/**
 * Ephemeral V3 stash after Mac XPC / ingest — bound to taskId + nonce (+ optional planHash).
 * Never logged. Cleared after successful password-deposit (or explicit wipe).
 * Wrong password does NOT consume the stash (holder may retry).
 */
import {createHash} from 'node:crypto';

const DEFAULT_TTL_MS=15*60*1000;

/**
 * @returns {{
 *  put:(taskId:string,opts:object)=>object,
 *  peek:(taskId:string)=>object|null,
 *  takeUtf8:(taskId:string)=>string,
 *  consume:(taskId:string)=>void,
 *  wipe:(taskId:string)=>void,
 *  has:(taskId:string)=>boolean,
 *  assertBound:(taskId:string,task:object,backupHash?:string)=>object,
 * }}
 */
export function createR537V3Stash({now=Date.now,ttlMs=DEFAULT_TTL_MS}={}){
 /** @type {Map<string,{buf:Buffer,digestSha256:string,taskNonce:string,planHash:string|null,source:string,at:number,expiresAt:number,consumed:boolean}>} */
 const map=new Map();

 function wipe(taskId){
  const row=map.get(taskId);
  if(row?.buf)row.buf.fill(0);
  map.delete(taskId);
 }

 function put(taskId,opts={}){
  if(typeof taskId!=='string'||!taskId)throw Object.assign(Error('taskId required'),{code:'STASH_TASK'});
  const text=typeof opts.keystoreUtf8==='string'
   ?opts.keystoreUtf8
   :Buffer.isBuffer(opts.keystoreUtf8)?opts.keystoreUtf8.toString('utf8'):null;
  if(typeof text!=='string'||!text)throw Object.assign(Error('keystoreUtf8 required'),{code:'STASH_EMPTY'});
  const digestSha256=opts.digestSha256
   ||createHash('sha256').update(text,'utf8').digest('hex');
  if(typeof opts.taskNonce!=='string'||!opts.taskNonce){
   throw Object.assign(Error('taskNonce required'),{code:'STASH_NONCE'});
  }
  wipe(taskId);
  const at=now();
  const row={
   buf:Buffer.from(text,'utf8'),
   digestSha256:String(digestSha256).toLowerCase(),
   taskNonce:opts.taskNonce,
   planHash:typeof opts.planHash==='string'?opts.planHash:null,
   source:opts.source||'INGEST',
   at,
   expiresAt:at+(typeof opts.ttlMs==='number'?opts.ttlMs:ttlMs),
   consumed:false,
  };
  map.set(taskId,row);
  return {taskId,digestSha256:row.digestSha256,expiresAt:row.expiresAt,source:row.source};
 }

 function peek(taskId){
  const row=map.get(taskId);
  if(!row)return null;
  if(row.expiresAt<=now()){wipe(taskId);return null;}
  return {
   digestSha256:row.digestSha256,
   taskNonce:row.taskNonce,
   planHash:row.planHash,
   source:row.source,
   at:row.at,
   expiresAt:row.expiresAt,
   consumed:row.consumed,
   bytes:row.buf.length,
  };
 }

 function assertBound(taskId,task,backupHash){
  const row=map.get(taskId);
  if(!row||row.expiresAt<=now()){
   wipe(taskId);
   throw Object.assign(Error('V3 stash missing or expired'),{code:'STASH_EXPIRED'});
  }
  if(row.consumed)throw Object.assign(Error('V3 stash already consumed'),{code:'STASH_CONSUMED'});
  if(!task||task.taskId!==taskId)throw Object.assign(Error('task mismatch'),{code:'TASK_MISMATCH'});
  if(task.nonce&&row.taskNonce!==task.nonce){
   throw Object.assign(Error('stash nonce mismatch'),{code:'NONCE_MISMATCH'});
  }
  if(task.expiresAt&&task.expiresAt<=now()){
   throw Object.assign(Error('task expired'),{code:'NONCE_EXPIRED'});
  }
  if(row.planHash&&task.planHash&&row.planHash!==task.planHash){
   throw Object.assign(Error('planHash mismatch'),{code:'PLAN_MISMATCH'});
  }
  if(typeof backupHash==='string'&&backupHash){
   if(backupHash.toLowerCase()!==row.digestSha256){
    throw Object.assign(Error('backupHash mismatch'),{code:'BACKUP_HASH_MISMATCH'});
   }
  }
  return row;
 }

 function takeUtf8(taskId){
  const row=map.get(taskId);
  if(!row||row.expiresAt<=now()||row.consumed){
   wipe(taskId);
   throw Object.assign(Error('V3 stash unavailable'),{code:'STASH_UNAVAILABLE'});
  }
  return row.buf.toString('utf8');
 }

 function consume(taskId){
  const row=map.get(taskId);
  if(row){
   row.consumed=true;
   if(row.buf)row.buf.fill(0);
  }
  map.delete(taskId);
 }

 return {put,peek,takeUtf8,consume,wipe,has:(id)=>Boolean(peek(id)),assertBound,_map:map};
}
