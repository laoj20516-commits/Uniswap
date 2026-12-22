// OS-local management only: database access grants lock/status, never a browser session or signing authority.
import {randomBytes} from 'node:crypto';
export const CONTROL_TTL_MS=5000;
const fail=(code,message)=>{const e=Error(message);e.code=code;throw e;};
function row(db){try{return db.prepare('SELECT * FROM lw_local_control WHERE slot = 1').get();}catch{fail('CONTROL_UNAVAILABLE','服务尚未启用本机状态同步；请重启服务');}}
export function controlStatus(db,{nowMs=Date.now()}={}){
 const r=row(db);if(!r)return {online:false};
 const online=r.heartbeat_ms<=nowMs&&nowMs-r.heartbeat_ms<CONTROL_TTL_MS;
 return {online,runId:r.run_id,updatedAtMs:r.heartbeat_ms,...JSON.parse(r.status_json),lockPending:!!r.request_id&&r.request_id!==r.ack_id};
}
export function requestControlLock(db,{nowMs=Date.now(),requestId=randomBytes(16).toString('hex')}={}){
 const r=row(db);if(!r||r.heartbeat_ms>nowMs||nowMs-r.heartbeat_ms>=CONTROL_TTL_MS)fail('SERVICE_OFFLINE','服务未运行或状态已过期；未发送锁定请求');
 if(r.request_id&&r.request_id!==r.ack_id)fail('CONTROL_BUSY','已有锁定请求等待处理');
 const out=db.prepare('UPDATE lw_local_control SET request_id = ? WHERE slot = 1 AND run_id = ? AND heartbeat_ms = ? AND (request_id IS NULL OR request_id = ack_id)').run(requestId,r.run_id,r.heartbeat_ms);
 if(out.changes!==1)fail('CONTROL_CHANGED','服务状态已变化，请重新查询');
 return {requestId,runId:r.run_id};
}
export function lockAcknowledged(db,{requestId,runId}){
 const r=row(db);if(!r||r.run_id!==runId)fail('SERVICE_CHANGED','服务已重启，不能确认旧请求');
 return r.ack_id===requestId;
}
export function createLocalControl({db,runId,status,lock,nowMs=Date.now}){
 db.exec('CREATE TABLE IF NOT EXISTS lw_local_control (slot INTEGER PRIMARY KEY CHECK(slot=1),run_id TEXT NOT NULL,heartbeat_ms INTEGER NOT NULL,status_json TEXT NOT NULL,request_id TEXT,ack_id TEXT)');
 const old=row(db),now=nowMs();
 if(old&&old.run_id!==runId&&old.heartbeat_ms<=now&&now-old.heartbeat_ms<CONTROL_TTL_MS)fail('CONTROL_IN_USE','本实例已有服务运行');
 db.prepare('INSERT INTO lw_local_control (slot,run_id,heartbeat_ms,status_json) VALUES (1,?,?,?) ON CONFLICT(slot) DO UPDATE SET run_id=excluded.run_id,heartbeat_ms=excluded.heartbeat_ms,status_json=excluded.status_json,request_id=NULL,ack_id=NULL').run(runId,now,JSON.stringify(status()));
 const pending=()=>{const r=row(db);return !r||r.run_id!==runId||!!r.request_id&&r.request_id!==r.ack_id;};
 function tick(){
  const r=row(db);if(!r||r.run_id!==runId)fail('SERVICE_CHANGED','本实例服务身份已变化');
  if(r.request_id&&r.request_id!==r.ack_id){
   lock(); // throws on failure: never acknowledges an uncompleted lock.
   db.prepare('UPDATE lw_local_control SET ack_id=? WHERE slot=1 AND run_id=? AND request_id=?').run(r.request_id,runId,r.request_id);
  }
  db.prepare('UPDATE lw_local_control SET heartbeat_ms=?,status_json=? WHERE slot=1 AND run_id=?').run(nowMs(),JSON.stringify(status()),runId);
 }
 function stop(){db.prepare('UPDATE lw_local_control SET heartbeat_ms=0 WHERE slot=1 AND run_id=?').run(runId);}
 return {tick,pending,stop};
}
