import test from 'node:test';
import assert from 'node:assert/strict';
import {createUnlockThrottle,UNLOCK_BASE_DELAY_MS,UNLOCK_MAX_DELAY_MS} from '../scripts/unified-workflow/owner-unlock-throttle.mjs';

const wrong=()=>{throw Object.assign(Error('wrong password'),{code:'PASSWORD_REJECTED'});};

function lab(){
 const clock={now:1_000_000};let kdfRuns=0;
 const throttle=createUnlockThrottle({now:()=>clock.now});
 const attempt=fn=>throttle.run(()=>{kdfRuns++;return fn();});
 return {clock,throttle,attempt,get kdfRuns(){return kdfRuns;}};
}

test('should refuse further attempts without running the KDF after five wrong passwords',async()=>{
 const l=lab();
 for(let i=0;i<5;i++)await assert.rejects(l.attempt(wrong),{code:'PASSWORD_REJECTED'});
 await assert.rejects(l.attempt(()=>'right'),{code:'UNLOCK_THROTTLED',retryAfterMs:UNLOCK_BASE_DELAY_MS});
 assert.equal(l.kdfRuns,5);
 l.clock.now+=UNLOCK_BASE_DELAY_MS-1;
 await assert.rejects(l.attempt(()=>'right'),{code:'UNLOCK_THROTTLED',retryAfterMs:1});
 assert.equal(l.kdfRuns,5);
});

test('should double the wait for each further failure up to the cap',async()=>{
 const l=lab();
 for(let i=0;i<5;i++)await assert.rejects(l.attempt(wrong));
 for(let extra=1;extra<=8;extra++){
  l.clock.now+=UNLOCK_MAX_DELAY_MS;
  await assert.rejects(l.attempt(wrong),{code:'PASSWORD_REJECTED'});
  assert.equal(l.throttle.status().retryAfterMs,Math.min(UNLOCK_MAX_DELAY_MS,UNLOCK_BASE_DELAY_MS*2**extra));
 }
 assert.equal(l.throttle.status().retryAfterMs,UNLOCK_MAX_DELAY_MS);
});

test('should reset the count when the password is right',async()=>{
 const l=lab();
 for(let i=0;i<4;i++)await assert.rejects(l.attempt(wrong));
 assert.equal(await l.attempt(()=>'right'),'right');
 for(let i=0;i<4;i++)await assert.rejects(l.attempt(wrong),{code:'PASSWORD_REJECTED'});
 assert.equal(l.throttle.status().throttled,false);
});

test('should refuse a second attempt while one is still running',async()=>{
 const l=lab();let finish;
 const first=l.attempt(()=>new Promise(r=>{finish=r;}));
 await assert.rejects(l.attempt(()=>'parallel'),{code:'UNLOCK_BUSY'});
 assert.equal(l.kdfRuns,1);
 finish('done');assert.equal(await first,'done');
 assert.equal(await l.attempt(()=>'next'),'next');
});
