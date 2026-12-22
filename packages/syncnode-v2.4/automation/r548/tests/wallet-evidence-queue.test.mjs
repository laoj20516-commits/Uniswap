import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { writeWalletConnectionArtifact } from '../../r564/wallet-connection-artifact.mjs';
import { openWalletEvidenceQueue } from '../wallet-evidence-queue.mjs';

const address = 'TURkt1DrJpL97drta3wPYdRLUjkHXXmUtg';

test('replay after publishing evidence and before recording completion reuses the archive', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncnode-evidence-replay-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'jobs.sqlite');
  const write = job => writeWalletConnectionArtifact({ ...job, evidenceDir: dir });
  const first = openWalletEvidenceQueue(file, job => {
    write(job);
    throw new Error('interrupted before recording completion');
  });
  try {
    await assert.rejects(first.submit({ address, bindingId: 'replayed' }), /interrupted/);
  } finally {
    await first.close();
  }
  const before = fs.readdirSync(dir).filter(name => /^wallet-connection-\d+-/.test(name));
  assert.equal(before.length, 1);
  const restart = openWalletEvidenceQueue(file, write);
  await restart.close();
  assert.deepEqual(fs.readdirSync(dir).filter(name => /^wallet-connection-\d+-/.test(name)), before);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'wallet-connection.json'))).bindingId, 'replayed');
  const db = new DatabaseSync(file);
  try {
    assert.equal(db.prepare('SELECT count(*) AS total FROM wallet_evidence_jobs').get().total, 0);
  } finally {
    db.close();
  }
});

test('failed SQLite admission does not start or acknowledge an evidence write', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncnode-evidence-admission-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'jobs.sqlite');
  const queue = openWalletEvidenceQueue(file, () => assert.fail('uncommitted task was started'));
  const db = new DatabaseSync(file);
  try {
    db.exec(`CREATE TRIGGER deny_insert BEFORE INSERT ON wallet_evidence_jobs
      BEGIN SELECT RAISE(ABORT, 'injected storage write failure'); END`);
    assert.throws(() => queue.submit({ address }), /injected storage write failure/);
    assert.equal(db.prepare('SELECT count(*) AS total FROM wallet_evidence_jobs').get().total, 0);
  } finally {
    db.close();
    await queue.close();
  }
});
