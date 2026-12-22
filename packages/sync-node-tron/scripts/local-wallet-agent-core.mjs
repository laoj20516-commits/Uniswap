// Local Wallet Agent capability state. No password, private key or ciphertext is returned to a connected website.
import {randomBytes,createHash}from 'node:crypto';
export const agentFail=(code,message)=>{const e=Error(message);e.code=code;throw e;};
const id=()=>randomBytes(24).toString('base64url');
export function normalizeAgentOrigin(value){let u;try{u=new URL(value);}catch{agentFail('ORIGIN','网站来源无效');}if(u.origin!==value||u.username||u.password||!(u.protocol==='https:'||(u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname))))agentFail('ORIGIN','仅接受 HTTPS 网站或本机开发来源');return u.origin;}
export function createAgentConnections({now=Date.now,ttlMs=10*60000}={}){
 const pending=new Map(),grants=new Map();
 const prune=()=>{for(const m of [pending,grants])for(const[k,v]of m)if(v.expiresAt<=now())m.delete(k);};
 return {
  request(session,origin,nonce){prune();normalizeAgentOrigin(origin);if(!/^[A-Za-z0-9_-]{32,100}$/.test(nonce))agentFail('NONCE','连接挑战无效');if(pending.size>=32)agentFail('BUSY','待处理连接过多');const requestId=id();pending.set(requestId,{session,origin,nonce,expiresAt:now()+60000});return {requestId,origin,expiresAt:now()+60000};},
  approve(session,requestId){prune();const p=pending.get(requestId);if(!p||p.session!==session)agentFail('CONNECTION','连接请求不存在或已过期');pending.delete(requestId);const connectionId=id();grants.set(connectionId,{...p,expiresAt:now()+ttlMs});return {connectionId,origin:p.origin,expiresAt:now()+ttlMs,permissions:['status','requestSetup','signTransfer','autoSignTransfer','lock','disconnect']};},
  require(session,connectionId){prune();const g=grants.get(connectionId);if(!g||g.session!==session)agentFail('CONNECTION','连接已失效，请重新连接');return g;},
  revoke(session,connectionId){const g=grants.get(connectionId);if(g?.session!==session)agentFail('CONNECTION','连接已失效');grants.delete(connectionId);},
  clear(){pending.clear();grants.clear();},
  count(){prune();return grants.size;},
 };
}
export function createAgentVault({unlockKey,now=Date.now,ttlMs=10*60000}={}){
 let key=null,owner=null,deadline=0,epoch=0;let failures=[];
 const lock=()=>{key?.fill(0);key=null;owner=null;deadline=0;epoch++;};
 const status=()=>{if(key&&now()>=deadline)lock();return {locked:!key,owner,expiresAt:key?deadline:null,generation:epoch};};
 function adopt(bytes,ownerHex,start){if(epoch!==start)agentFail('CANCELLED','解锁已取消');if(!Buffer.isBuffer(bytes)||bytes.length!==32)agentFail('KEY','无法加载此账户');lock();key=Buffer.from(bytes);owner=ownerHex;deadline=now()+ttlMs;return status();}
 return {
  status,lock,
  async unlock(blob,password,ownerHex){failures=failures.filter(t=>now()-t<60000);if(failures.length>=5)agentFail('RATE_LIMIT','密码错误次数过多，请一分钟后重试');lock();const start=epoch;let bytes;try{bytes=await unlockKey(blob,password,ownerHex);return adopt(bytes,ownerHex,start);}catch(e){failures.push(now());throw e;}finally{bytes?.fill(0);}},
  /** Adopt a 32-byte private key already recovered by auto-unlock (caller wipes its copy). */
  unlockFromKey(bytes,ownerHex){lock();const start=epoch;try{return adopt(bytes,ownerHex,start);}finally{/* caller owns bytes */}},
  async use(expectedEpoch,fn){const s=status();if(s.locked||s.generation!==expectedEpoch)agentFail('LOCKED','钱包已锁定或授权已变化');const copy=Buffer.from(key);try{const out=await fn(copy);if(status().locked||epoch!==expectedEpoch)agentFail('CANCELLED','签名期间钱包已锁定，不返回签名');return out;}finally{copy.fill(0);}},
 };}
export const agentDigest=bytes=>createHash('sha256').update(bytes).digest('hex');
