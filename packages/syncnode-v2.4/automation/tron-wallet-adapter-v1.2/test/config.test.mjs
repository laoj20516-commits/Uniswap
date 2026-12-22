import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_WC_PROJECT_ID, resolveProjectId} from '../config.mjs';

const id = 'a'.repeat(32);

test('should use the shared monorepo project ID when no variable is set', () => {
  assert.deepEqual(resolveProjectId({}), {projectId: DEFAULT_WC_PROJECT_ID, source: 'default'});
});

test('should prefer the TRON-specific variable over the shared SyncNode variables', () => {
  const env = {SYNCNODE_TRON_WC_PROJECT_ID: id, SYNCNODE_WALLETCONNECT_PROJECT_ID: 'b'.repeat(32), WALLETCONNECT_PROJECT_ID: 'c'.repeat(32)};
  assert.deepEqual(resolveProjectId(env), {projectId: id, source: 'SYNCNODE_TRON_WC_PROJECT_ID'});
  assert.equal(resolveProjectId({SYNCNODE_WALLETCONNECT_PROJECT_ID: id, WALLETCONNECT_PROJECT_ID: 'c'.repeat(32)}).projectId, id);
  assert.equal(resolveProjectId({WALLETCONNECT_PROJECT_ID: ' ' + id + ' '}).projectId, id);
});

test('should disable WalletConnect when the chosen variable is explicitly empty, without falling back', () => {
  assert.deepEqual(resolveProjectId({SYNCNODE_TRON_WC_PROJECT_ID: '', WALLETCONNECT_PROJECT_ID: id}),
    {projectId: null, source: 'SYNCNODE_TRON_WC_PROJECT_ID'});
  assert.equal(resolveProjectId({SYNCNODE_WALLETCONNECT_PROJECT_ID: '  '}).projectId, null);
});

test('should reject a malformed project ID instead of skipping to another source', () => {
  assert.throws(() => resolveProjectId({SYNCNODE_TRON_WC_PROJECT_ID: 'short', WALLETCONNECT_PROJECT_ID: id}), /SYNCNODE_TRON_WC_PROJECT_ID/);
  assert.throws(() => resolveProjectId({SYNCNODE_WALLETCONNECT_PROJECT_ID: 'g'.repeat(32)}), /Invalid/);
});
