import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync,appendFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {store,engine,plan} from '../src/core.mjs';
const p={network:'nile',mode:'SIMULATION',amount:'1'};
for(const [name,change] of [['mainnet',{network:'mainnet'}],['live',{mode:'LIVE'}],['zero',{amount:'0'}],['large',{amount:'1000001'}],['external',{recipient:'T123'}]])test(name,()=>assert.throws(()=>plan({...p,...change}),/PLAN_REJECTED/));
function fixture(fn){const d=mkdtempSync(join(tmpdir(),'r562-'));try{fn(d)}finally{rmSync(d,{recursive:true,force:true})}}
test('single use and recovery',()=>fixture(d=>{let db=store(d),e=engine(db),id=e.create(p).id;e.run(id);assert.throws(()=>e.run(id));db.close();db=store(d);e=engine(db);assert.throws(()=>e.run(id));assert.equal(e.status().broadcastEnabled,false);db.close()}));
test('stop persists',()=>fixture(d=>{let db=store(d),e=engine(db);e.stop();assert.throws(()=>e.create(p));db.close();db=store(d);e=engine(db);assert.equal(e.status().stopped,true);e.resume();e.create(p);db.close()}));
test('instance lock',()=>fixture(d=>{const db=store(d);assert.throws(()=>store(d));db.close()}));
test('audit corruption rejected',()=>fixture(d=>{const db=store(d);db.add('X');db.close();appendFileSync(join(d,'audit.jsonl'),'{}\n');assert.throws(()=>store(d),/AUDIT_INVALID/)}));
