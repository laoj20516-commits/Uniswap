import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  archiveState,
  findAccountCreated,
  mergeInstanceManifest,
  provenanceFrom,
  resumeDecision,
  writeJsonAtomic,
} from '../scripts/account-v11-create-core.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const AF = new ethers.Interface(JSON.parse(fs.readFileSync(new URL('../build-tvm/SyncAccountFactory.json', import.meta.url), 'utf8')).abi);

const FACTORY = '414f50217c14999d457e355503b3f23dfbd8560cd7';
const ACCOUNT_EVM = '0xcb8c3cb9eb50b13f81006b4d9278a2688f260fa3';
const SUBMITTER = '416d29ee05c891c880b9348c9998cd97cd948de6a9';
const OTHER = '41aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const TX1 = 'a'.repeat(64);
const TX2 = 'b'.repeat(64);

const tmpDir = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v11-create-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

const accountCreatedLog = ({ factoryHex41 = FACTORY, account = ACCOUNT_EVM, creatorHex41 = SUBMITTER } = {}) => {
  const enc = AF.encodeEventLog(AF.getEvent('AccountCreated'), [account, ethers.ZeroHash, ethers.ZeroHash, '0x' + creatorHex41.slice(2)]);
  return { address: factoryHex41.slice(2), topics: enc.topics.map((t) => t.slice(2)), data: enc.data.slice(2) };
};

const manifest = (provenance, account = '41' + ACCOUNT_EVM.slice(2)) => ({
  hex41: { account, factory: FACTORY },
  configVerified: { pass: true, checkedAt: 'now' },
  provenance,
});

test('should return resolved / failed only for final chain statuses', () => {
  const state = { txID: TX1, expiration: 1_000 };
  assert.equal(resumeDecision({ state, status: 'SUCCESS', nowMs: 0 }).action, 'resolved');
  assert.equal(resumeDecision({ state, status: 'FAILED', nowMs: 0 }).action, 'failed');
});

test('should allow a rebuild only when the recorded txID is NOT_FOUND past expiration plus slack', () => {
  const state = { txID: TX1, expiration: 1_000 };
  assert.equal(resumeDecision({ state, status: 'NOT_FOUND', nowMs: 1_000 + 60_000 }).action, 'wait');
  assert.equal(resumeDecision({ state, status: 'NOT_FOUND', nowMs: 1_000 + 60_001 }).action, 'rebuild');
  for (const status of ['PENDING', 'UNKNOWN', undefined]) {
    assert.equal(resumeDecision({ state, status, nowMs: Number.MAX_SAFE_INTEGER }).action, 'wait', String(status));
  }
});

test('should never rebuild when the recorded expiration is missing or malformed', () => {
  for (const expiration of [undefined, null, 'x', Number.NaN]) {
    assert.equal(resumeDecision({ state: { txID: TX1, expiration }, status: 'NOT_FOUND', nowMs: Number.MAX_SAFE_INTEGER }).action, 'wait');
  }
});

test('should find AccountCreated only from the factory and for the given account', () => {
  assert.deepEqual(findAccountCreated({ AF, logs: [accountCreatedLog()], factoryHex41: FACTORY, accountEvm: ACCOUNT_EVM }), { creatorHex41: SUBMITTER });
  assert.equal(findAccountCreated({ AF, logs: [accountCreatedLog({ factoryHex41: OTHER })], factoryHex41: FACTORY, accountEvm: ACCOUNT_EVM }), null);
  assert.equal(findAccountCreated({ AF, logs: [accountCreatedLog({ account: '0x' + '11'.repeat(20) })], factoryHex41: FACTORY, accountEvm: ACCOUNT_EVM }), null);
  assert.equal(findAccountCreated({ AF, logs: [], factoryHex41: FACTORY, accountEvm: ACCOUNT_EVM }), null);
  assert.equal(findAccountCreated({ AF, logs: undefined, factoryHex41: FACTORY, accountEvm: ACCOUNT_EVM }), null);
});

test('should attribute creation only with an AccountCreated log and a matching creator', () => {
  const ours = provenanceFrom({ discovery: 'd', txID: TX1, created: { creatorHex41: SUBMITTER }, submitterHex41: SUBMITTER });
  assert.equal(ours.createdByThisScript, true);
  assert.equal(ours.createTxID, TX1);

  const theirs = provenanceFrom({ discovery: 'd', txID: TX1, created: { creatorHex41: OTHER }, submitterHex41: SUBMITTER });
  assert.equal(theirs.createdByThisScript, false);
  assert.equal(theirs.createTxID, TX1);

  const reused = provenanceFrom({ discovery: 'd', txID: TX1, created: null, submitterHex41: SUBMITTER });
  assert.deepEqual([reused.createdByThisScript, reused.createTxID, reused.submittedTxID], [false, null, TX1]);

  const unknown = provenanceFrom({ discovery: 'd', txID: null, created: null, submitterHex41: SUBMITTER });
  assert.deepEqual([unknown.createdByThisScript, unknown.createTxID, unknown.submittedTxID], [null, null, null]);
});

test('should keep an established createTxID when a later run finds existing code without attribution', () => {
  const first = mergeInstanceManifest(null, manifest(provenanceFrom({ discovery: 'broadcast', txID: TX1, created: { creatorHex41: SUBMITTER }, submitterHex41: SUBMITTER })));
  const later = mergeInstanceManifest(first, { ...manifest(provenanceFrom({ discovery: 'found existing code', txID: null, created: null, submitterHex41: SUBMITTER })), configVerified: { pass: true, checkedAt: 'later' } });

  assert.equal(later.provenance.createTxID, TX1);
  assert.equal(later.provenance.createdByThisScript, true);
  assert.equal(later.configVerified.checkedAt, 'later', 'config check is refreshed independently');
  assert.equal(later.provenanceObservations.length, 2);
  assert.equal(later.provenanceObservations[1].createTxID, null, 'the unattributed observation is kept as history');
});

test('should upgrade unattributed provenance once a createTxID is established', () => {
  const first = mergeInstanceManifest(null, manifest(provenanceFrom({ discovery: 'found', txID: null, created: null, submitterHex41: SUBMITTER })));
  const later = mergeInstanceManifest(first, manifest(provenanceFrom({ discovery: 'receipt', txID: TX1, created: { creatorHex41: OTHER }, submitterHex41: SUBMITTER })));
  assert.equal(later.provenance.createTxID, TX1);
  assert.equal(later.provenance.createdByThisScript, false);
});

test('should refuse conflicting createTxIDs and a different account or factory', () => {
  const first = mergeInstanceManifest(null, manifest(provenanceFrom({ discovery: 'a', txID: TX1, created: { creatorHex41: SUBMITTER }, submitterHex41: SUBMITTER })));
  assert.throws(() => mergeInstanceManifest(first, manifest(provenanceFrom({ discovery: 'b', txID: TX2, created: { creatorHex41: SUBMITTER }, submitterHex41: SUBMITTER }))), /conflicting createTxID/);
  assert.throws(() => mergeInstanceManifest(first, manifest(first.provenance, '41' + '22'.repeat(20))), /different account/);
  assert.throws(() => mergeInstanceManifest(first, { ...manifest(first.provenance), hex41: { account: first.hex41.account, factory: OTHER } }), /different factory/);
});

test('should write JSON atomically without leaving temp files and archive state instead of deleting it', (t) => {
  const dir = tmpDir(t);
  const file = path.join(dir, 'state.json');
  writeJsonAtomic(file, { txID: TX1 });
  writeJsonAtomic(file, { txID: TX1, broadcast: { state: 'UNKNOWN' } });
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { txID: TX1, broadcast: { state: 'UNKNOWN' } });
  assert.deepEqual(fs.readdirSync(dir), ['state.json']);

  const archived = archiveState(file, 'resolved', 123);
  assert.equal(fs.existsSync(file), false);
  assert.equal(path.basename(archived), 'state.resolved-123.json');
  assert.equal(JSON.parse(fs.readFileSync(archived, 'utf8')).txID, TX1);
});

test('should fsync the temp file before renaming and refuse to leave a new destination when fsync fails', (t) => {
  const dir = tmpDir(t);
  const file = path.join(dir, 'state.json');
  writeJsonAtomic(file, { txID: TX1 });

  const order = [];
  const realFsync = fs.fsyncSync.bind(fs);
  writeJsonAtomic(file, { txID: TX2 }, {
    fsyncSync: (fd) => {
      order.push('fsync');
      realFsync(fd);
      order.push('fsync-done');
    },
  });
  assert.deepEqual(order, ['fsync', 'fsync-done']);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).txID, TX2);
  assert.deepEqual(fs.readdirSync(dir), ['state.json']);

  assert.throws(
    () => writeJsonAtomic(file, { txID: 'should-not-land' }, {
      fsyncSync: () => {
        throw Object.assign(Error('EIO: simulated fsync failure'), { code: 'EIO' });
      },
    }),
    { code: 'EIO' },
  );
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).txID, TX2, 'destination unchanged when fsync fails');
  assert.deepEqual(fs.readdirSync(dir), ['state.json'], 'failed temp removed; no broadcast-safe state without fsync');
});
