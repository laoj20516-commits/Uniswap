import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PINNED_PROBE,
  PINNED_VERIFIED_IDS,
  loadPinnedCapabilityEvidence,
  parseCapabilityEvidence,
  UnifiedWalletAdapter,
  R542_STAGES,
  R542AuthorizationEngine,
  R542TransactionEngine,
  ProviderSigner,
} from '../src/wallet/index.mjs';
import { NILE_GENESIS, CHAIN_IDS } from '../src/constants.mjs';

test('should load pinned TronLink 4.11.2 Nile capability evidence without upgrading sign', async () => {
  const pinned = await loadPinnedCapabilityEvidence();
  assert.equal(pinned.entryKey, PINNED_PROBE.registryKey);
  assert.equal(pinned.realSignatureVerified, false);
  assert.equal(pinned.summary.historicalOnly, true);
  assert.deepEqual([...pinned.summary.verifiedIds].sort(), [...PINNED_VERIFIED_IDS].sort());
  assert.equal(pinned.registry.status(pinned.entryKey, 'tronWeb.trx.sign'), 'detected');
  assert.equal(pinned.registry.status(pinned.entryKey, 'adapter.signTransaction'), 'absent-layer');
  assert.equal(pinned.network.genesis, NILE_GENESIS);
  assert.equal(pinned.network.chainId, CHAIN_IDS.nile);
  assert.match(pinned.provenance.scope, /not be treated as a new verification/i);
});

test('should refuse parse when evidence kind or genesis mismatches', () => {
  assert.throws(() => parseCapabilityEvidence({ kind: 'other', registry: { schema:1, entries:[] } }), /kind/i);
});

test('should bind provider path and refuse absent adapter layer', async () => {
  const pinned = await loadPinnedCapabilityEvidence();
  const adapter = new UnifiedWalletAdapter({
    registry: pinned.registry,
    entryKey: pinned.entryKey,
    realSignatureVerified: pinned.realSignatureVerified,
  });
  assert.equal(adapter.supports('tronWeb.trx.sign'), true);
  assert.equal(adapter.supports('tronWeb.trx.sendRawTransaction'), false);

  const fakeTw = {
    ready: true,
    defaultAddress: { hex: '41aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', base58: PINNED_PROBE.ownerBase58 },
    fullNode: { host: 'https://nile.trongrid.io' },
    solidityNode: { host: 'https://nile.trongrid.io' },
    trx: {
      getBlockByNumber: async () => ({ blockID: NILE_GENESIS }),
      sign: async (tx) => ({ ...tx, signature: ['00'] }),
    },
  };
  adapter.bindSource(fakeTw);
  assert.equal(adapter.snapshot().sourceKind, 'provider');
  assert.throws(() => adapter.bindSource({}, { preferAdapter: true }), /ADAPTER_LAYER_ABSENT/);
  assert.throws(() => adapter.routeTransactionSigner(), /REAL_SIGNATURE_UNVERIFIED/);
  const routed = adapter.routeTransactionSigner({ allowUnverifiedSignProbe: true });
  assert.equal(typeof routed.sign, 'function');
  assert.ok(routed instanceof Object);
});

test('should connect accounts and assert wallet A from pinned owner', async () => {
  const pinned = await loadPinnedCapabilityEvidence();
  const adapter = new UnifiedWalletAdapter({ registry: pinned.registry, realSignatureVerified: false });
  const connected = await adapter.connectAccounts({
    request: async () => [PINNED_PROBE.ownerBase58],
  });
  assert.equal(connected.account, PINNED_PROBE.ownerBase58);
  assert.equal(adapter.assertOwnerA(), true);
  const other = new UnifiedWalletAdapter({ registry: pinned.registry });
  await other.connectAccounts({ request: async () => ['TOtherAddressNotWalletA____________'] });
  assert.throws(() => other.assertOwnerA(), /OWNER_MISMATCH/);
});

test('should keep daily mode closed until production flags and stages complete', async () => {
  const pinned = await loadPinnedCapabilityEvidence();
  const adapter = new UnifiedWalletAdapter({ registry: pinned.registry, realSignatureVerified: false });
  const auth = new R542AuthorizationEngine({
    adapterSnapshot: adapter.snapshot(),
    production: { realSignatureVerified: false },
  });
  assert.equal(R542_STAGES.length, 16);
  assert.equal(auth.status().stages.find(s => s.id === 'connect-tronlink').status, 'completed');
  assert.equal(auth.dailyModeAllowed(), false);
  assert.throws(() => auth.openDailyMode('nope'), /DAILY_MODE_BLOCKED/);

  const required = [
    'verify-keystore', 'recover-address', 'assert-wallet-a', 'read-owner-permission',
    'init-owner-keyvault', 'vault-roundtrip', 'configure-signer-s', 'approve-active', 'permission-readback',
  ];
  for (const id of required) auth.complete(id, `lab ${id}`);
  auth.setProductionFlags({
    ownerKeyVaultReady: true,
    independentSignerReady: true,
    activePermissionOnChain: true,
    deviceApprovalWired: true,
    realSignatureVerified: true,
  });
  assert.equal(auth.dailyModeAllowed(), true);
  const opened = auth.openDailyMode('all production gates met in lab fixture');
  assert.equal(opened.stages.find(s => s.id === 'daily-mode').status, 'completed');
});

test('should refuse one-click execute without production adapters even when daily allowed', async () => {
  const pinned = await loadPinnedCapabilityEvidence();
  const auth = new R542AuthorizationEngine({ production: {
    ownerKeyVaultReady: true, independentSignerReady: true, activePermissionOnChain: true,
    deviceApprovalWired: true, realSignatureVerified: true,
  } });
  for (const id of [
    'connect-tronlink', 'verify-keystore', 'recover-address', 'assert-wallet-a', 'read-owner-permission',
    'init-owner-keyvault', 'vault-roundtrip', 'configure-signer-s', 'approve-active', 'permission-readback',
  ]) auth.complete(id, `fixture ${id}`);
  assert.equal(auth.dailyModeAllowed(), true);

  const blocked = new R542TransactionEngine({ authorization: auth });
  await assert.rejects(
    () => blocked.confirmAndExecute({ plan: { network: 'nile', token: 'USDT', amount: '1' }, approval: {} }),
    /PRODUCTION_ADAPTERS_REQUIRED/,
  );

  const adapter = new UnifiedWalletAdapter({
    registry: pinned.registry,
    realSignatureVerified: false,
  });
  const withUnverified = new R542TransactionEngine({
    authorization: auth,
    adapter,
    verifyApproval: async () => true,
    signAndBroadcast: async () => ({ status: 'SUCCESS', txID: 'ab'.repeat(32) }),
  });
  await assert.rejects(
    () => withUnverified.confirmAndExecute({ plan: { network: 'nile' }, approval: {} }),
    /REAL_SIGNATURE_UNVERIFIED/,
  );

  const audits = [];
  const readyAdapter = new UnifiedWalletAdapter({
    registry: pinned.registry,
    realSignatureVerified: true,
  });
  readyAdapter.bindSource({
    ready: true,
    defaultAddress: { hex: '41aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' },
    fullNode: { host: 'https://nile.trongrid.io' },
    solidityNode: { host: 'https://nile.trongrid.io' },
    trx: { getBlockByNumber: async () => ({ blockID: NILE_GENESIS }), sign: async (tx) => tx },
  });
  const ok = new R542TransactionEngine({
    authorization: auth,
    adapter: readyAdapter,
    verifyApproval: async () => true,
    signAndBroadcast: async () => ({ status: 'SUCCESS', txID: 'cd'.repeat(32), receipt: { result: 'SUCCESS' } }),
    audit: async (r) => { audits.push(r); },
  });
  const result = await ok.confirmAndExecute({ plan: { network: 'nile', token: 'USDT' }, approval: { ok: true } });
  assert.equal(result.status, 'SUCCESS');
  assert.equal(audits.length, 1);
  assert.equal(ProviderSigner.requirements['sign.transaction'], 'tronWeb.trx.sign');
});
