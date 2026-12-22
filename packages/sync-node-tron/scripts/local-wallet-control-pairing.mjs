import {createHash,randomBytes} from 'node:crypto';
const fail=(code,message)=>{const e=Error(message);e.code=code;throw e;};
const digest=s=>createHash('sha256').update(s).digest('hex');
export function createControlPairing({auth,store,ready,nowMs=Date.now,ttlMs=60000,sessionTtlMs=600000}){
 const grants=new Map();let failures=[];
 const live=id=>{const s=store.getSession(id);return s&&!s.revokedAt&&s.expiresAtMs>nowMs()?s:null;};
 function prune(){for(const [k,g]of grants)if(g.expiresAtMs<=nowMs()||!live(g.sessionId))grants.delete(k);}
 return {
  begin(session){
   prune();if(!session||!live(session.sessionId))fail('CONTROL_AUTH','需要有效登录会话');
   if(!ready())fail('CONTROL_LOCKED','钱包尚未解锁');
   for(const [k,g]of grants)if(g.sessionId===session.sessionId)grants.delete(k);
   if(grants.size>=32)fail('CONTROL_BUSY','待连接授权过多');
   const code=randomBytes(24).toString('base64url'),expiresAtMs=nowMs()+ttlMs;
   grants.set(digest(code),{sessionId:session.sessionId,expiresAtMs});
   return {code,expiresAtMs,permissions:['STATUS','LOCK','UNLOCK_WITH_USER_VERIFICATION','TRANSFER_SIGN_AND_BROADCAST_IF_ENABLED'],sessionTtlMs};
  },
  connect(code){
   prune();failures=failures.filter(t=>nowMs()-t<60000);if(failures.length>=5)fail('CONTROL_RATE_LIMIT','连接失败次数过多，请稍后再试');
   const key=typeof code==='string'&&/^[A-Za-z0-9_-]{32}$/.test(code)?digest(code):'';
   const grant=grants.get(key),parent=grant?live(grant.sessionId):null;
   if(!grant||!parent||!ready()){failures.push(nowMs());fail('CONTROL_CODE','授权码无效、过期或钱包已锁定');}
   grants.delete(key);
   const session=auth.issueSession(parent.userId,{notAfterMs:Math.min(parent.expiresAtMs,nowMs()+sessionTtlMs)});
   return {session};
  },
  clear(){grants.clear();},
 };
}
