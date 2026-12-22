// R5.35 in-memory unlock sessions. Never persist unlockToken material or wrap keys to disk.
import {createHash,randomBytes} from 'node:crypto';
import {wipe} from '../local-wallet-vault-format.mjs';
import {UNLOCK_TTL_MS} from '../password-vault.mjs';

const hash=token=>createHash('sha256').update(token).digest('hex');
const reject=(code,message)=>Object.assign(Error(message),{code});

/**
 * Process-local Map: tokenHash → { owner, vaultId, expiresAt, wrapKey }.
 * TTL default 15 minutes. Expiry, lock, owner wipe, and process restart all erase wrap keys.
 */
export function createPasswordUnlockSessions({ttlMs=UNLOCK_TTL_MS,now=Date.now,maxSessions=64}={}){
 if(!Number.isSafeInteger(ttlMs)||ttlMs<60000||ttlMs>3600000)throw Error('Unlock session TTL must be between 1 minute and 1 hour');
 const sessions=new Map();
 const sweep=setInterval(()=>{purge();},30000);sweep.unref?.();

 function erase(entry){if(entry?.wrapKey)wipe(entry.wrapKey);if(entry){entry.wrapKey=null;entry.owner=null;entry.vaultId=null;}}

 function purge(){
  const t=now();
  for(const [h,s]of sessions)if(s.expiresAt<=t){erase(s);sessions.delete(h);}
 }

 return {
  ttlMs,
  close(){clearInterval(sweep);for(const s of sessions.values())erase(s);sessions.clear();},
  purge,
  create({owner,vaultId,wrapKey}){
   purge();
   if(typeof owner!=='string'||!owner)throw reject('UNLOCK_INVALID','Owner required for unlock session');
   if(!(wrapKey instanceof Uint8Array)||wrapKey.length!==32)throw reject('UNLOCK_INVALID','wrapKey must be 32 bytes');
   if(sessions.size>=maxSessions)throw reject('UNLOCK_BUSY','Too many unlock sessions');
   const unlockToken=randomBytes(32).toString('base64url'),expiresAt=now()+ttlMs;
   const copy=new Uint8Array(wrapKey);
   sessions.set(hash(unlockToken),{owner,vaultId,expiresAt,wrapKey:copy});
   wipe(wrapKey);
   return {unlockToken,expiresAt,ttlMs};
  },
  /** Return live session (wrapKey still owned by the map). Throws if missing/expired. */
  require(token,{owner=null,vaultId=null}={}){
   purge();
   if(typeof token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(token))throw reject('UNLOCK_REQUIRED','Valid unlockToken required');
   const s=sessions.get(hash(token));
   if(!s||s.expiresAt<=now()||!s.wrapKey){if(s){erase(s);sessions.delete(hash(token));}throw reject('UNLOCK_EXPIRED','Unlock session expired or missing; enter the V3 Keystore password again');}
   if(owner!==null&&s.owner!==owner)throw reject('UNLOCK_OWNER_MISMATCH','Unlock session is for another Owner');
   if(vaultId!==null&&s.vaultId!==vaultId)throw reject('UNLOCK_VAULT_MISMATCH','Unlock session is for another vault');
   return s;
  },
  lock(token){
   if(typeof token!=='string')return {locked:false};
   const h=hash(token),s=sessions.get(h);
   if(!s)return {locked:false};
   erase(s);sessions.delete(h);return {locked:true};
  },
  lockOwner(owner){
   let n=0;
   for(const [h,s]of sessions)if(s.owner===owner){erase(s);sessions.delete(h);n++;}
   return {locked:n};
  },
  status(owner=null){
   purge();
   if(owner===null){
    const any=[...sessions.values()].find(s=>s.expiresAt>now());
    return {mode:'PASSWORD_SESSION',ttlMs,unlocked:Boolean(any),expiresAt:any?.expiresAt??null};
   }
   let best=null;
   for(const s of sessions.values())if(s.owner===owner&&s.expiresAt>now()&&(!best||s.expiresAt>best.expiresAt))best=s;
   return {mode:'PASSWORD_SESSION',ttlMs,unlocked:Boolean(best),expiresAt:best?.expiresAt??null};
  },
 };
}
