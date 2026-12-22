import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WALLET_A } from '../../r56/src/owner-migration.mjs';
import { fakeAcl } from '../../../../../sync-node-tron/test-node/helpers/fake-acl.mjs';
import { verifyOwnerIdentity } from '../src/identity.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../../../');

test('should keep address match false when the authorized backup is absent', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncnode-r59-empty-'));
  try {
    const report = verifyOwnerIdentity({ acl: fakeAcl(), repoRoot, env: { LOCALAPPDATA: dir } });
    assert.equal(report.executionStatus, 'NOT_STARTED');
    assert.equal(report.blocker, 'KEY_SOURCE_NOT_CONFIGURED');
    assert.equal(report.addressMatch, false);
    assert.equal(report.addressVerified, false);
    assert.equal(report.derivedAddress, null);
    assert.notEqual(report.derivedAddress, WALLET_A);
    assert.equal(report.configured, false);
    assert.equal(report.ownerKeyVaultInitialized, false);
    assert.equal(report.nileExecuted, false);
    assert.equal(report.nileBroadcasts, 0);
    assert.equal(report.simulatedPasses, 0);
    assert.equal(fs.existsSync(path.join(dir, 'SyncNodeTron', 'owner-a', 'owner-key-vault.json')), false);
    const text = JSON.stringify(report);
    assert.equal(text.includes('privateKey'), false);
    assert.equal(text.includes('password'), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('should keep the R5.3 through R5.8 reports unchanged', () => {
  const root = path.resolve(repoRoot, 'packages/syncnode-v2.4/root-lab/wallet-research');
  const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  assert.equal(read(path.join(root, 'r53/out/r54-compatibility-report.json')).testAddress, 'TVFaezxZfa6pCvTvQUGUG43JKLvhoVTSGo');
  assert.equal(read(path.join(root, 'r57/out/completion-report.json')).blockedAt, 'BACKUP');
  const r58 = read(path.join(root, 'r58/out/execution-report.json'));
  assert.equal(r58.mode, 'R58_REAL_OWNER_MIGRATION_EXECUTION');
  assert.equal(r58.execution, 'NOT_STARTED');
  assert.equal(r58.simulatedPasses, 0);
  assert.equal(r58.steps.every((step) => step.state === 'not-executed'), true);
});
