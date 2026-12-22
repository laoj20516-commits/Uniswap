import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fakeAcl } from '../../../../../sync-node-tron/test-node/helpers/fake-acl.mjs';
import { executeRealOwnerMigration } from '../src/execution.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../../../');

test('should leave real execution not started when no authorized backup is configured', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncnode-r58-empty-'));
  try {
    const report = executeRealOwnerMigration({
      acl: fakeAcl(),
      repoRoot,
      env: { LOCALAPPDATA: dir },
    });
    assert.equal(report.execution, 'NOT_STARTED');
    assert.equal(report.blocker, 'KEY_SOURCE_NOT_CONFIGURED');
    assert.equal(report.addressVerified, false);
    assert.equal(report.configured, false);
    assert.equal(report.ownerKeyVaultInitialized, false);
    assert.equal(report.simulatedPasses, 0);
    assert.equal(report.nileBroadcasts, 0);
    assert.equal(report.nileAccepted, false);
    assert.equal(report.steps.every((step) => step.state === 'not-executed'), true);
    assert.equal(fs.existsSync(path.join(dir, 'SyncNodeTron', 'owner-a', 'owner-key-vault.json')), false);
    const text = JSON.stringify(report);
    assert.equal(text.includes('privateKey'), false);
    assert.equal(text.includes('password'), false);
    assert.equal(text.includes('ciphertext'), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('should keep the R5.3 through R5.7 reports unchanged', () => {
  const root = path.resolve(repoRoot, 'packages/syncnode-v2.4/root-lab/wallet-research');
  const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  assert.equal(read(path.join(root, 'r53/out/r54-compatibility-report.json')).testAddress, 'TVFaezxZfa6pCvTvQUGUG43JKLvhoVTSGo');
  assert.equal(read(path.join(root, 'r55/out/migration-report.json')).addressVerified, false);
  assert.equal(read(path.join(root, 'r56/out/owner-migration-report.json')).identity.code, 'KEY_SOURCE_NOT_CONFIGURED');
  const r57 = read(path.join(root, 'r57/out/completion-report.json'));
  assert.equal(r57.mode, 'R57_AUTHORIZED_OWNER_MIGRATION_COMPLETION');
  assert.equal(r57.blockedAt, 'BACKUP');
  assert.equal(r57.nileBroadcasts, 0);
});
