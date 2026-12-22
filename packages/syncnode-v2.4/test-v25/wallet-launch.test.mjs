import assert from 'node:assert/strict';
import test from 'node:test';
import { createWalletConnectionLock, describeLaunchFailure } from '../web/v25/walletconnect-native.mjs';
import { isWalletScopeRejection, walletConnectionEvidence } from '../web/v25/wallet-connection-status.mjs';

test('reports approval only for the selected, unexpired account scope and does not infer app launch', () => {
  const approval = {chain: 'tron:0x2b6653dc', address: 'owner', expiresAt: 200};
  const state = {status: 'connected', address: 'owner', sessionApproval: approval};
  assert.deepEqual(walletConnectionEvidence('Mainnet', state, 100), {
    launch: 'UNOBSERVED', chain: 'CHAIN_COMPATIBLE', approval: 'SESSION_APPROVED', session: 'SESSION_CONNECTED',
  });
  assert.equal(walletConnectionEvidence('Nile', state, 100).session, 'UNVERIFIED');
  assert.equal(walletConnectionEvidence('Mainnet', {...state, address: 'other'}, 100).approval, 'UNVERIFIED');
  assert.equal(walletConnectionEvidence('Mainnet', state, 200).session, 'UNVERIFIED');
  assert.equal(walletConnectionEvidence('Nile', {failureReason: 'UNSUPPORTED_SCOPE'}).chain, 'SCOPE_REJECTED');
  assert.equal(isWalletScopeRejection({cause: {code: 5100}}), true);
  assert.equal(isWalletScopeRejection({code: 5000}), false);
});

test('blocks a second connection entry until the first settles and unlocks after failure', async () => {
  const busyStates = [];
  const run = createWalletConnectionLock(busy => busyStates.push(busy));
  const attempt = Promise.withResolvers();
  const first = run(() => attempt.promise);
  await run(() => assert.fail('second connector started while the first was pending'));
  const rejected = assert.rejects(first, /cancelled/);
  attempt.reject(Error('cancelled'));
  await rejected;
  assert.equal(await run(() => 'retry'), 'retry');
  assert.deepEqual(busyStates, [true, false, true, false]);
});

test('reports an AppKit close, wallet rejection and expiry as separate outcomes', () => {
  assert.match(describeLaunchFailure({ name: 'WalletWindowClosedError' }), /关闭连接窗口/);
  assert.match(describeLaunchFailure({ cause: { code: 5000 } }), /钱包拒绝/);
  assert.match(describeLaunchFailure({ message: 'Proposal expired' }), /超时/);
});

test('never reflects SDK details or pairing links in launch status', () => {
  assert.equal(
    describeLaunchFailure({ message: 'Unknown error with wc:private-pairing-data' }),
    '连接未完成。请检查钱包中的连接状态和 Nile 兼容性。',
  );
});
