import test from 'node:test';
import assert from 'node:assert/strict';
import { LAB_NETWORK, assertLabScope, assertRealFlowInput } from '../../src/guard.mjs';
import { createMockWallet } from '../../src/mocks.mjs';
import { createSyntheticMaterial, sealVault, openVault, vaultStatus } from '../../src/keyvault.mjs';
import { redact } from '../../src/redact.mjs';

test('should reject a lab approval, lab account and lab network at the real-flow entry', () => {
  const wallet = createMockWallet();
  const approval = { origin: wallet.origin, mock: true, status: 'approved' };
  assert.throws(() => assertRealFlowInput({ approval }), { code: 'MOCK_APPROVAL_REJECTED_BY_REAL_FLOW' });
  assert.throws(() => assertRealFlowInput({ account: wallet }), { code: 'MOCK_ACCOUNT_REJECTED_BY_REAL_FLOW' });
  assert.throws(() => assertRealFlowInput({ network: LAB_NETWORK }), { code: 'LAB_NETWORK_REJECTED_BY_REAL_FLOW' });
});

test('should accept real-flow input that carries no lab artifact', () => {
  assert.equal(assertRealFlowInput({ approval: { status: 'approved' }, account: { address: 'T...' }, network: 'nile' }), true);
});

test('should refuse lab scope on a real network or a non-mock account', () => {
  const wallet = createMockWallet();
  assert.throws(() => assertLabScope({ network: 'nile', account: wallet }), { code: 'LAB_NETWORK_REQUIRED' });
  assert.throws(() => assertLabScope({ network: LAB_NETWORK, account: { address: 'TReal' } }), { code: 'MOCK_ACCOUNT_REQUIRED' });
  assert.doesNotThrow(() => assertLabScope({ network: LAB_NETWORK, account: wallet }));
});

test('should round-trip synthetic material through the lab vault', () => {
  const material = createSyntheticMaterial();
  const env = sealVault(material, 'correct-horse-battery');
  assert.deepEqual(openVault(env, 'correct-horse-battery'), material);
});

test('should fail to unlock with a wrong password', () => {
  const env = sealVault(createSyntheticMaterial(), 'correct-horse-battery');
  assert.throws(() => openVault(env, 'wrong-password-123'), { code: 'VAULT_UNLOCK_FAILED' });
});

test('should detect ciphertext tampering through the integrity fingerprint', () => {
  const env = sealVault(createSyntheticMaterial(), 'correct-horse-battery');
  const flipped = (env.ciphertext[0] === 'a' ? 'b' : 'a') + env.ciphertext.slice(1);
  assert.throws(() => openVault({ ...env, ciphertext: flipped }, 'correct-horse-battery'), { code: 'VAULT_INTEGRITY_FAILED' });
});

test('should refuse to seal material that is not lab-tagged', () => {
  assert.throws(() => sealVault({ material: 'abc' }, 'correct-horse-battery'), { code: 'LAB_MATERIAL_REQUIRED' });
  assert.throws(() => sealVault(createSyntheticMaterial(), 'short'), { code: 'PASSWORD_TOO_SHORT' });
});

test('should expose vault status without ciphertext or salt', () => {
  const status = vaultStatus(sealVault(createSyntheticMaterial(), 'correct-horse-battery'));
  assert.equal(status.vaultConfigured, true);
  assert.equal(JSON.stringify(status).includes('ciphertext'), false);
  assert.deepEqual(vaultStatus(null), { vaultConfigured: false });
});

test('should redact secrets but keep boolean status flags', () => {
  const out = redact({ wallet: { privateKey: 'x', mnemonic: 'x', password: 'x', hasSignature: true, isBound: false, address: 'LAB1' } });
  assert.equal(out.wallet.privateKey, '[REDACTED]');
  assert.equal(out.wallet.mnemonic, '[REDACTED]');
  assert.equal(out.wallet.hasSignature, true);
  assert.equal(out.wallet.isBound, false);
  assert.equal(out.wallet.address, 'LAB1');
});
