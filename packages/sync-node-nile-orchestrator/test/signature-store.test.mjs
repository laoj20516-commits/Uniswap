import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Trx } from 'tronweb';
import { SignatureStore } from '../src/signature-store.mjs';
import { TEST_KEY, OWNER } from './fixture.mjs';

function fixture(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'syncnode-signatures-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return {dir,store:new SignatureStore(dir,{account:OWNER})};
}
test('persists original signatures, compares pinned account, deduplicates across restart',t=>{
  const {dir,store}=fixture(t), message='Local offline signature storage test';
  const body={kind:'message',message,signature:Trx.signMessageV2(message,TEST_KEY)};
  const result=store.verifyAndSave(body);assert.equal(result.matches,true);
  const saved=JSON.parse(fs.readFileSync(path.join(dir,`${result.evidenceId}.json`)));
  assert.deepEqual(saved.payload,body);assert.equal(saved.broadcastEnabled,false);
  assert.equal(new SignatureStore(dir,{account:OWNER}).verifyAndSave(body).evidenceId,result.evidenceId);
  assert.equal(fs.readdirSync(dir).length,1);
});
test('wrong signer is saved as mismatch; malformed input and secret fields are rejected',t=>{
  const {dir,store}=fixture(t), message='Wrong signer';
  const result=store.verifyAndSave({kind:'message',message,signature:Trx.signMessageV2(message,'2'.padStart(64,'0'))});
  assert.equal(result.matches,false);
  assert.throws(()=>store.verifyAndSave({kind:'message',message,signature:'bad'}));
  assert.throws(()=>store.verifyAndSave({kind:'message',message,signature:'bad',privateKey:'never-save'}));
  assert.equal(fs.readdirSync(dir).length,1);
});
test('duplicate submission detects corrupted evidence instead of overwriting',t=>{
  const {dir,store}=fixture(t), message='Integrity';
  const body={kind:'message',message,signature:Trx.signMessageV2(message,TEST_KEY)};
  const result=store.verifyAndSave(body), file=path.join(dir,`${result.evidenceId}.json`);
  const saved=JSON.parse(fs.readFileSync(file));saved.expectedAccount='tampered';fs.writeFileSync(file,JSON.stringify(saved));
  assert.throws(()=>store.verifyAndSave(body),/integrity/);
});
