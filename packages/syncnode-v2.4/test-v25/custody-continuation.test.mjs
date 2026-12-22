import test from 'node:test';
import assert from 'node:assert/strict';
import {createCustodyContinuation} from '../web/v25/custody-continuation.mjs';

test('explicit consent and device approval automatically commit once across concurrent triggers',async()=>{
 let resolve,commits=0;
 const approval=new Promise(r=>{resolve=r;});
 const next=createCustodyContinuation({isCurrent:()=>true,isConsented:()=>true,isApproved:()=>approval,commit:async()=>{commits++;}});
 const a=next(),b=next();assert.equal(a,b);assert.equal(commits,0);
 resolve(true);assert.equal(await a,true);assert.equal(commits,1);
});
test('no consent never requests approval or commits',async()=>{
 const next=createCustodyContinuation({isCurrent:()=>true,isConsented:()=>false,isApproved:()=>{throw Error('unexpected');},commit:()=>{throw Error('unexpected');}});
 assert.equal(await next(),false);
});
test('account switch, expiry or withdrawn consent during approval prevents commit',async()=>{
 for(const revoke of ['current','consent']){
  let current=true,consent=true;
  const next=createCustodyContinuation({isCurrent:()=>current,isConsented:()=>consent,isApproved:async()=>{if(revoke==='current')current=false;else consent=false;return true;},commit:()=>{throw Error('unexpected');}});
  assert.equal(await next(),false);
 }
});
test('pending or non-boolean device approval cannot initialize',async()=>{
 for(const approved of [false,'true',null]){
  const next=createCustodyContinuation({isCurrent:()=>true,isConsented:()=>true,isApproved:async()=>approved,commit:()=>{throw Error('unexpected');}});
  assert.equal(await next(),false);
 }
});
