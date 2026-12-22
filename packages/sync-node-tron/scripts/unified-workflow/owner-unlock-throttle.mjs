// Online guessing limit for the V3 Keystore password. Checked before any KDF work runs.
const reject=(code,message,extra={})=>Object.assign(Error(message),{code,...extra});

export const UNLOCK_FREE_FAILURES=5;
export const UNLOCK_BASE_DELAY_MS=30_000;
export const UNLOCK_MAX_DELAY_MS=900_000;

/**
 * One attempt at a time; after UNLOCK_FREE_FAILURES consecutive wrong passwords each further attempt waits
 * UNLOCK_BASE_DELAY_MS doubling up to UNLOCK_MAX_DELAY_MS. A correct password resets the count.
 * Process-local: a restart clears it, which an attacker who only reaches HTTPS cannot trigger.
 */
export function createUnlockThrottle({now=Date.now,freeFailures=UNLOCK_FREE_FAILURES,baseDelayMs=UNLOCK_BASE_DELAY_MS,maxDelayMs=UNLOCK_MAX_DELAY_MS}={}){
 let failures=0,blockedUntil=0,busy=false;
 return {
  async run(attempt){
   if(busy)throw reject('UNLOCK_BUSY','Another unlock attempt is in progress');
   const wait=blockedUntil-now();
   if(wait>0)throw reject('UNLOCK_THROTTLED','Too many wrong passwords; wait before trying again',{retryAfterMs:wait});
   busy=true;
   try{
    const out=await attempt();
    failures=0;blockedUntil=0;
    return out;
   }catch(error){
    failures++;
    if(failures>=freeFailures)blockedUntil=now()+Math.min(maxDelayMs,baseDelayMs*2**(failures-freeFailures));
    throw error;
   }finally{busy=false;}
  },
  status(){const wait=blockedUntil-now();return {failures,throttled:wait>0,retryAfterMs:wait>0?wait:0};},
 };
}
