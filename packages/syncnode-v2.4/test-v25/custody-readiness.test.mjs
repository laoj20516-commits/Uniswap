import test from 'node:test';
import assert from 'node:assert/strict';
import {custodyReadiness} from '../server/custody-readiness.mjs';
const base={owner:'owner-a',vaultOwner:null,configured:false,backupReady:true,deviceBound:true,enabled:true};
test('old vault cannot satisfy a new Owner or allow overwrite',()=>{
 for(const vaultOwner of ['owner-b',null]){
  const r=custodyReadiness({...base,configured:true,vaultOwner});
  assert.equal(r.state,'VAULT_OWNER_CONFLICT');assert.equal(r.canUnlock,false);assert.equal(r.canInitialize,false);assert.equal(r.canOverwrite,false);
 }
});
test('matching vault still requires explicit unlock',()=>{
 const r=custodyReadiness({...base,configured:true,vaultOwner:'owner-a'});
 assert.equal(r.state,'AWAIT_EXPLICIT_UNLOCK');assert.equal(r.canUnlock,true);
});
test('missing production prerequisites are not success',()=>{
 for(const [patch,state] of [[{enabled:false},'CUSTODY_UNAVAILABLE'],[{deviceBound:false},'AWAIT_DEVICE_BINDING'],[{backupReady:false},'AWAIT_OFFICIAL_V3_HANDOFF']]){
  const r=custodyReadiness({...base,...patch});assert.equal(r.state,state);assert.equal(r.canInitialize,false);assert.equal(r.productionE2eSuccess,false);
 }
});
test('ready state requests consent rather than performing custody or transactions',()=>{
 const r=custodyReadiness(base);assert.equal(r.state,'READY_FOR_EXPLICIT_CUSTODY_CONSENT');assert.equal(r.canInitialize,true);assert.equal(r.broadcastAttempted,false);
});
