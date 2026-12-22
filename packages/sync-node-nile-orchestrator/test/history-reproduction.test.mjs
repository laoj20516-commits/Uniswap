import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {verifyHistoricalBundle} from '../src/nile-history-proof.mjs';
import {NILE_USDT} from '../src/nile-usdt.mjs';
import {NILE_GENESIS} from '../src/constants.mjs';
const root=new URL('../contracts/nile/'+NILE_USDT+'/',import.meta.url);
const read=name=>fs.readFileSync(new URL(name,root),'utf8');
const expected={deployment:read('deployment-bytecode.hex').trim(),runtime:read('runtime-bytecode.hex').trim(),genesisID:NILE_GENESIS,contract:NILE_USDT};
const bundle=()=>JSON.parse(read('history/trongrid.bundle.json'));
test('both saved historical views verify transaction inclusion, signed header and exact deployment/receipt runtime',()=>{
  for(const endpoint of ['trongrid','nileex']) {
    const r=verifyHistoricalBundle(JSON.parse(read('history/'+endpoint+'.bundle.json')),expected);
    assert.equal(r.blockNumber,7086002);assert.equal(r.singleLeafMerkleRootVerified,true);
    assert.equal(r.headerWitnessSignatureVerified,true);assert.equal(r.consensusValidatedLocally,false);assert.equal(r.stateTrieProofAvailable,false);
  }
});
test('historical proof rejects modified deployment code and Merkle roots',()=>{
  const b=bundle();b.transaction.raw_data.contract[0].parameter.value.new_contract.bytecode='00';assert.throws(()=>verifyHistoricalBundle(b,expected));
  const c=bundle();c.block.block_header.raw_data.txTrieRoot='00'.repeat(32);assert.throws(()=>verifyHistoricalBundle(c,expected),/Merkle/);
  const d=bundle();d.block.blockID='00'.repeat(32);assert.throws(()=>verifyHistoricalBundle(d,expected),/pinned/);
});
test('historical proof rejects substituted runtime, invalid witness signatures and insufficient solid heads',()=>{
  const b=bundle();b.receipt.contractResult[0]='00';assert.throws(()=>verifyHistoricalBundle(b,expected),/runtime/);
  const c=bundle();c.block.block_header.witness_signature='00'.repeat(65);assert.throws(()=>verifyHistoricalBundle(c,expected));
  const d=bundle();d.solidHead.block_header.raw_data.number=7086001;assert.throws(()=>verifyHistoricalBundle(d,expected),/solid head/);
});
test('compiled executable equality remains distinct from full bytecode equality',()=>{
  const report=JSON.parse(read('reproduction/report.json'));
  const compiled=read('reproduction/build/runtime.compiled.hex').trim();
  const codeEnd=hex=>hex.length-(parseInt(hex.slice(-4),16)+2)*2;
  assert.equal(compiled.slice(0,codeEnd(compiled)),expected.runtime.slice(0,codeEnd(expected.runtime)));
  assert.equal(report.runtimeExecutableExact,true);
  assert.equal(report.fullRuntimeExact,compiled===expected.runtime);
  assert.equal(report.fullDeploymentWithArgumentsExact,read('reproduction/build/deployment-with-args.compiled.hex').trim()===expected.deployment);
  assert.equal(report.sourceCompilationPerformed,true);
});
