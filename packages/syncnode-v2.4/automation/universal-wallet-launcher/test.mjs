import {test} from 'node:test';
import assert from 'node:assert/strict';
import {simulate,validateEvidence,wallets,scenarios} from './core.mjs';
for(const w of wallets) for(const n of ['Nile','Mainnet']) for(const s of scenarios) test(`${w}/${n}/${s}`,()=>{const r=simulate(s,w,n);assert.equal(r.launch,s);assert.equal(r.realWalletOpened,false);assert.ok(validateEvidence(r));});
for(const args of [['bad'],['opened','bad'],['opened','TronLink','bad']]) test('invalid '+args.join('/'),()=>assert.throws(()=>simulate(...args)));
for(const patch of [{realWalletOpened:true},{authorization:'APPROVED'},{connection:'CONNECTED'},{mode:'LIVE'},{extra:'x'},{network:'bad'},{wallet:'bad'}]) test('reject '+JSON.stringify(patch),()=>assert.equal(validateEvidence({...simulate('opened'),...patch}),false));
test('null evidence',()=>assert.equal(validateEvidence(null),false));
