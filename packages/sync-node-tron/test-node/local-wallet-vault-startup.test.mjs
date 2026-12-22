import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createVault, VaultError, MAX_ENVELOPE_BYTES } from '../scripts/local-wallet-vault.mjs';
import { LOCAL_WALLET_RP_ID, inspectVaultAtStartup, trustedBindingForUnlock } from '../scripts/local-wallet-vault-startup.mjs';
import { TRUSTED, vaultParams, clone } from './local-wallet-vault.fixtures.mjs';

function vaultFixture(t, { allowedCredentialIds = null } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-vault-startup-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const p = vaultParams();
  const envelope = createVault({ ...p, rpId: LOCAL_WALLET_RP_ID, allowedCredentialIds });
  const vaultFile = path.join(dir, 'local-wallet.vault.json');
  fs.writeFileSync(vaultFile, JSON.stringify(envelope));
  const ownerHex41 = p.expectedOwner.hex41;
  const credentials = [{ credentialId: TRUSTED.credentialId, userId: 'u1', ownerHex41, revoked: false, userDisabled: false }];
  const args = { vaultFile, vaultId: TRUSTED.vaultId, ownerHex41, rpId: LOCAL_WALLET_RP_ID, credentials };
  const rewrite = (mutate) => { const e = clone(envelope); mutate(e); fs.writeFileSync(vaultFile, JSON.stringify(e)); };
  return { dir, envelope, vaultFile, ownerHex41, credentials, args, rewrite };
}

const codes = (state) => state.problems.map((p) => p.code);

test('a valid vault is readable and its binding trusted, but it stays locked with no signer', (t) => {
  const f = vaultFixture(t);
  const state = inspectVaultAtStartup(f.args);
  assert.deepEqual(codes(state), []);
  assert.equal(state.envelopeReadable, true);
  assert.equal(state.bindingTrusted, true);
  assert.equal(state.unlocked, false);
  assert.equal(state.signerAvailable, false);
  assert.deepEqual(state.trustedBinding, { vaultId: TRUSTED.vaultId, rpId: LOCAL_WALLET_RP_ID, credentialId: TRUSTED.credentialId });
  assert.equal('privateKeyHex' in state, false);
});

test('a missing, oversized, malformed or wrong-version envelope keeps the wallet locked with a specific reason', (t) => {
  const f = vaultFixture(t);
  const missing = inspectVaultAtStartup({ ...f.args, vaultFile: path.join(f.dir, 'nope.json') });
  assert.deepEqual(codes(missing), ['VAULT_FILE_MISSING']);
  assert.equal(missing.envelopeReadable, false);

  const dirAsFile = inspectVaultAtStartup({ ...f.args, vaultFile: f.dir });
  assert.deepEqual(codes(dirAsFile), ['VAULT_FILE_UNREADABLE']);

  let read = 0;
  const big = inspectVaultAtStartup({
    ...f.args, statFile: () => ({ isFile: () => true, size: MAX_ENVELOPE_BYTES + 1 }), readFile: () => { read += 1; return '{}'; },
  });
  assert.deepEqual(codes(big), ['VAULT_TOO_LARGE']);
  assert.equal(read, 0, 'an oversized file is rejected before it is read');

  fs.writeFileSync(f.vaultFile, '{not json');
  assert.deepEqual(codes(inspectVaultAtStartup(f.args)), ['VAULT_MALFORMED']);

  f.rewrite((e) => { e.passkeyWrappedDek.iv = 'AAAA'; });
  assert.deepEqual(codes(inspectVaultAtStartup(f.args)), ['VAULT_MALFORMED']);

  f.rewrite((e) => { e.formatVersion = 2; });
  const v2 = inspectVaultAtStartup(f.args);
  assert.deepEqual(codes(v2), ['VAULT_VERSION_UNSUPPORTED']);
  assert.equal(v2.envelopeReadable, false);
  assert.equal(v2.trustedBinding, null);
});

test('incomplete trusted inputs keep the wallet locked', (t) => {
  const f = vaultFixture(t);
  assert.deepEqual(codes(inspectVaultAtStartup({ ...f.args, vaultId: null })), ['VAULT_CONFIG_INCOMPLETE']);
  assert.deepEqual(codes(inspectVaultAtStartup({ ...f.args, ownerHex41: null })), ['VAULT_OWNER_UNKNOWN']);
  assert.deepEqual(codes(inspectVaultAtStartup({ ...f.args, rpId: '' })), ['VAULT_RP_UNKNOWN']);
});

test('binding is compared with trusted config: vaultId, rpId and owner come from config, not the envelope', (t) => {
  const f = vaultFixture(t);
  const wrongId = inspectVaultAtStartup({ ...f.args, vaultId: 'vault-other' });
  assert.deepEqual(codes(wrongId), ['VAULT_BINDING_MISMATCH']);
  assert.equal(wrongId.envelopeReadable, true, 'readable and trusted are reported separately');
  assert.equal(wrongId.bindingTrusted, false);
  assert.equal(wrongId.trustedBinding, null);

  assert.deepEqual(codes(inspectVaultAtStartup({ ...f.args, rpId: 'evil.example' })), ['VAULT_BINDING_MISMATCH']);
  assert.deepEqual(codes(inspectVaultAtStartup({ ...f.args, ownerHex41: '41' + '00'.repeat(20), credentials: f.credentials.map((c) => ({ ...c, ownerHex41: '41' + '00'.repeat(20) })) })), ['VAULT_OWNER_MISMATCH']);
});

test('credential ownership comes from server records: unavailable, unknown, revoked, disabled or foreign credentials stay locked', (t) => {
  const f = vaultFixture(t);
  const withCred = (patch) => inspectVaultAtStartup({ ...f.args, credentials: [{ ...f.credentials[0], ...patch }] });
  assert.deepEqual(codes(inspectVaultAtStartup({ ...f.args, credentials: null })), ['VAULT_CREDENTIALS_UNAVAILABLE']);
  assert.deepEqual(codes(inspectVaultAtStartup({ ...f.args, credentials: [] })), ['VAULT_CREDENTIAL_UNKNOWN']);
  assert.deepEqual(codes(withCred({ revoked: true })), ['VAULT_CREDENTIAL_REVOKED']);
  assert.deepEqual(codes(withCred({ userDisabled: true })), ['VAULT_CREDENTIAL_DISABLED']);
  assert.deepEqual(codes(withCred({ ownerHex41: '41' + '22'.repeat(20) })), ['VAULT_CREDENTIAL_OWNER_MISMATCH']);
});

test('allowedCredentialIds in the envelope is metadata only and never authorizes a credential', (t) => {
  const f = vaultFixture(t, { allowedCredentialIds: [TRUSTED.credentialId, 'cred-registered'] });
  const onlyOther = [{ credentialId: 'cred-registered', userId: 'u1', ownerHex41: f.ownerHex41, revoked: false, userDisabled: false }];
  assert.deepEqual(codes(inspectVaultAtStartup({ ...f.args, credentials: onlyOther })), ['VAULT_CREDENTIAL_UNKNOWN']);

  const state = inspectVaultAtStartup({ ...f.args, credentials: [...f.credentials, ...onlyOther] });
  assert.equal(state.bindingTrusted, true);
  assert.throws(
    () => trustedBindingForUnlock(state, onlyOther[0], { ownerHex41: f.ownerHex41 }),
    (e) => e instanceof VaultError && e.code === 'CREDENTIAL_NOT_BOUND',
    'a credential listed in allowedCredentialIds but without its own wrapped DEK cannot unlock',
  );
});

test('trustedBindingForUnlock requires a trusted startup state and an active credential record owned by A', (t) => {
  const f = vaultFixture(t);
  const state = inspectVaultAtStartup(f.args);
  const record = f.credentials[0];
  assert.deepEqual(trustedBindingForUnlock(state, record, { ownerHex41: f.ownerHex41 }), state.trustedBinding);

  const err = (c) => (e) => e instanceof VaultError && e.code === c;
  assert.throws(() => trustedBindingForUnlock(inspectVaultAtStartup({ ...f.args, credentials: null }), record, { ownerHex41: f.ownerHex41 }), err('VAULT_LOCKED'));
  assert.throws(() => trustedBindingForUnlock(state, null, { ownerHex41: f.ownerHex41 }), err('CREDENTIAL_NOT_BOUND'));
  assert.throws(() => trustedBindingForUnlock(state, { ...record, revoked: true }, { ownerHex41: f.ownerHex41 }), err('CREDENTIAL_INACTIVE'));
  assert.throws(() => trustedBindingForUnlock(state, { ...record, userDisabled: true }, { ownerHex41: f.ownerHex41 }), err('CREDENTIAL_INACTIVE'));
  assert.throws(() => trustedBindingForUnlock(state, { ...record, ownerHex41: '41' + '33'.repeat(20) }, { ownerHex41: f.ownerHex41 }), err('CREDENTIAL_OWNER_MISMATCH'));
});
