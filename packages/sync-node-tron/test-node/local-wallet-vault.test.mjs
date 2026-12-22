import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  createVault, unlockWithPasskey, unlockWithRecovery, verifyVault, isVaultEnvelope, assertEnvelopeStructure,
  parseVaultEnvelope, envelopePrfInput, recoveryKeysEqual, newRecoveryKey, drainAuthenticatedDecipher, b64decodeStrict,
  VaultError, VAULT_PROJECT, VAULT_FORMAT_VERSION, MAX_ENVELOPE_BYTES,
} from '../scripts/local-wallet-vault.mjs';
import {
  syntheticPrf, OTHER_CRED_SECRET, deriveOwner, TRUSTED, vaultParams, clone, flipCt,
} from './local-wallet-vault.fixtures.mjs';

const code = (c) => (err) => err instanceof VaultError && err.code === c;

function makeVault(overrides) {
  const p = vaultParams(overrides);
  const envelope = createVault(p);
  return { ...p, envelope, opts: { trusted: { ...TRUSTED }, deriveOwner, expectedOwner: p.expectedOwner } };
}

test('PRF correspondence: discard the creation output, re-evaluate PRF on the stored input, and unlock', () => {
  const { privateKeyHex, prfInput, recoveryKey, prf, envelope, opts } = makeVault();
  assert.equal(envelope.project, VAULT_PROJECT);
  assert.equal(envelope.formatVersion, VAULT_FORMAT_VERSION);
  assert.ok(Buffer.from(envelopePrfInput(envelope)).equals(prfInput), 'stored prfInput is exactly the caller input');

  const freshOutput = prf(envelopePrfInput(envelope));
  assert.equal(unlockWithPasskey(envelope, freshOutput, opts).privateKeyHex, privateKeyHex);
  assert.equal(unlockWithRecovery(envelope, recoveryKey, opts).privateKeyHex, privateKeyHex);
});

test('an envelope whose stored PRF input differs from the one used at creation cannot be unlocked', () => {
  const { prf, envelope, opts } = makeVault();
  const drifted = clone(envelope);
  drifted.prfInput = crypto.randomBytes(32).toString('base64');
  assert.throws(() => unlockWithPasskey(drifted, prf(envelopePrfInput(drifted)), opts), code('DECRYPT_FAILED'));
});

test('evaluatePrf: the passkey self-check re-evaluates PRF on the input read back from the envelope', () => {
  const p = vaultParams();
  const seen = [];
  const envelope = createVault({ ...p, evaluatePrf: (input) => { seen.push(Buffer.from(input)); return p.prf(input); } });
  assert.equal(seen.length, 1);
  assert.ok(seen[0].equals(p.prfInput));
  assert.ok(isVaultEnvelope(envelope));

  // A different credential (or a PRF evaluated on another input) fails creation instead of saving a dead envelope.
  assert.throws(() => createVault({ ...vaultParams(), evaluatePrf: syntheticPrf(OTHER_CRED_SECRET) }), code('DECRYPT_FAILED'));
  assert.throws(() => createVault({ ...vaultParams(), evaluatePrf: 'nope' }), code('BAD_INPUT'));
});

test('envelope stores no secret material (private key, PRF output, recovery key)', () => {
  const { privateKeyHex, prfOutput, recoveryKey, envelope } = makeVault();
  const json = JSON.stringify(envelope);
  assert.ok(!json.includes(privateKeyHex));
  for (const secret of [prfOutput, recoveryKey]) {
    assert.ok(!json.includes(secret.toString('base64')));
    assert.ok(!json.includes(secret.toString('hex')));
  }
});

test('wrong PRF output and wrong recovery key are rejected with DECRYPT_FAILED', () => {
  const { envelope, opts } = makeVault();
  assert.throws(() => unlockWithPasskey(envelope, crypto.randomBytes(32), opts), code('DECRYPT_FAILED'));
  assert.throws(() => unlockWithRecovery(envelope, crypto.randomBytes(32), opts), code('DECRYPT_FAILED'));
});

test('PRF input, PRF output and recovery key must be exactly 32 bytes', () => {
  const { envelope, opts } = makeVault();
  assert.throws(() => unlockWithPasskey(envelope, crypto.randomBytes(16), opts), /exactly 32 bytes/);
  assert.throws(() => unlockWithPasskey(envelope, crypto.randomBytes(48), opts), /exactly 32 bytes/);
  assert.throws(() => unlockWithRecovery(envelope, crypto.randomBytes(31), opts), /exactly 32 bytes/);
  assert.throws(() => createVault({ ...vaultParams(), prfInput: crypto.randomBytes(16) }), /PRF input must be exactly 32 bytes/);
  assert.throws(() => createVault({ ...vaultParams(), prfOutput: crypto.randomBytes(48) }), /PRF output must be exactly 32 bytes/);
  assert.throws(() => createVault({ ...vaultParams(), recoveryKey: crypto.randomBytes(16) }), /recovery key must be exactly 32 bytes/);
});

test('tampering is path-specific: privkey box breaks both, each wrapped DEK breaks only its own path', () => {
  {
    const { prfOutput, recoveryKey, envelope, opts } = makeVault();
    flipCt(envelope.privateKeyCiphertext);
    assert.throws(() => unlockWithPasskey(envelope, prfOutput, opts), code('DECRYPT_FAILED'));
    assert.throws(() => unlockWithRecovery(envelope, recoveryKey, opts), code('DECRYPT_FAILED'));
  }
  {
    const { prfOutput, recoveryKey, envelope, opts } = makeVault();
    flipCt(envelope.passkeyWrappedDek);
    assert.throws(() => unlockWithPasskey(envelope, prfOutput, opts), code('DECRYPT_FAILED'));
    assert.doesNotThrow(() => unlockWithRecovery(envelope, recoveryKey, opts));
  }
  {
    const { prfOutput, recoveryKey, envelope, opts } = makeVault();
    flipCt(envelope.recoveryWrappedDek);
    assert.throws(() => unlockWithRecovery(envelope, recoveryKey, opts), code('DECRYPT_FAILED'));
    assert.doesNotThrow(() => unlockWithPasskey(envelope, prfOutput, opts));
  }
});

test('the trusted binding is supplied by the caller, not read from the envelope', () => {
  const { prfOutput, envelope, opts } = makeVault();
  for (const trusted of [{ ...TRUSTED, vaultId: 'other' }, { ...TRUSTED, rpId: 'evil.example' }, { ...TRUSTED, credentialId: 'cred-x' }]) {
    assert.throws(() => unlockWithPasskey(envelope, prfOutput, { ...opts, trusted }), code('BINDING_MISMATCH'));
  }
  assert.throws(() => unlockWithPasskey(envelope, prfOutput, { ...opts, trusted: undefined }), /trusted binding .* is required/);
});

test('owner context is mandatory on unlock: deriveOwner, well-formed expectedOwner, and a match', () => {
  const { prfOutput, envelope, opts } = makeVault();
  assert.throws(() => unlockWithPasskey(envelope, prfOutput, { ...opts, expectedOwner: undefined }), code('BAD_INPUT'));
  assert.throws(() => unlockWithPasskey(envelope, prfOutput, { ...opts, deriveOwner: undefined }), code('BAD_INPUT'));
  for (const hex41 of ['TXV32sBLxTsVAyAcsJrpdFdrFxGvonZiW9', '41' + 'zz'.repeat(20), '41' + '00'.repeat(21), '42' + '00'.repeat(20), '']) {
    assert.throws(() => unlockWithPasskey(envelope, prfOutput, { ...opts, expectedOwner: { hex41 } }), code('BAD_INPUT'), hex41);
  }
  assert.throws(
    () => unlockWithPasskey(envelope, prfOutput, { ...opts, expectedOwner: { hex41: '41' + '00'.repeat(20) } }),
    code('OWNER_MISMATCH'),
  );
  assert.throws(
    () => unlockWithPasskey(envelope, prfOutput, { ...opts, expectedOwner: { ...opts.expectedOwner, base58: 'Tsomeone-else' } }),
    code('OWNER_MISMATCH'),
  );
  assert.throws(() => unlockWithPasskey(envelope, prfOutput, { ...opts, deriveOwner: () => ({}) }), code('OWNER_DERIVE_FAILED'));
});

test('a tampered public owner in the envelope is rejected even when the key decrypts', () => {
  const { prfOutput, recoveryKey, envelope, opts } = makeVault();
  const hexTampered = clone(envelope);
  hexTampered.owner.hex41 = '41' + '11'.repeat(20);
  assert.throws(() => unlockWithPasskey(hexTampered, prfOutput, opts), code('ENVELOPE_OWNER_MISMATCH'));
  const b58Tampered = clone(envelope);
  b58Tampered.owner.base58 = 'Tattacker';
  assert.throws(() => unlockWithRecovery(b58Tampered, recoveryKey, opts), code('ENVELOPE_OWNER_MISMATCH'));
});

test('createVault requires the owner context and rejects a key that is not A', () => {
  const p = vaultParams();
  assert.throws(() => createVault({ ...p, expectedOwner: undefined }), code('BAD_INPUT'));
  assert.throws(() => createVault({ ...p, deriveOwner: undefined }), code('BAD_INPUT'));
  assert.throws(() => createVault({ ...p, expectedOwner: { hex41: 'T' + 'x'.repeat(33) } }), code('BAD_INPUT'));
  assert.throws(() => createVault({ ...p, expectedOwner: { hex41: '41' + '00'.repeat(20) } }), code('OWNER_MISMATCH'));
  assert.throws(() => createVault({ ...p, privateKeyHex: 'xyz' }), /64 hex/);
  assert.throws(() => createVault({ ...p, credentialId: '' }), /required/);
});

test('assertEnvelopeStructure enforces version, algorithms, lengths and canonical base64', () => {
  const { envelope } = makeVault();
  assert.equal(assertEnvelopeStructure(envelope), envelope);
  const mutants = {
    version: (e) => (e.formatVersion = 99),
    aead: (e) => (e.alg.aead = 'AES-128-GCM'),
    kdf: (e) => (e.alg.kdf = 'PBKDF2'),
    salt16: (e) => (e.hkdfSalt.passkey = Buffer.alloc(16).toString('base64')),
    prfInput16: (e) => (e.prfInput = Buffer.alloc(16).toString('base64')),
    iv16: (e) => (e.privateKeyCiphertext.iv = Buffer.alloc(16).toString('base64')),
    tag8: (e) => (e.passkeyWrappedDek.tag = Buffer.alloc(8).toString('base64')),
    ct16: (e) => (e.recoveryWrappedDek.ct = Buffer.alloc(16).toString('base64')),
    ownerHex: (e) => (e.owner.hex41 = '00'.repeat(21)),
    ownerUpper: (e) => (e.owner.hex41 = e.owner.hex41.toUpperCase()),
    illegalChar: (e) => (e.prfInput = e.prfInput.slice(0, -2) + '*='),
    base64url: (e) => (e.hkdfSalt.recovery = e.hkdfSalt.recovery.replace(/[A-Za-z]/, '-')),
    noPadding: (e) => (e.prfInput = e.prfInput.replace(/=+$/, '')),
    whitespace: (e) => (e.prfInput = e.prfInput.slice(0, 10) + '\n' + e.prfInput.slice(10)),
    nonZeroPadBits: (e) => (e.prfInput = 'A'.repeat(42) + 'B='),
    bindingType: (e) => (e.vaultId = 7),
  };
  for (const [name, mut] of Object.entries(mutants)) {
    const e = clone(envelope);
    mut(e);
    assert.throws(() => assertEnvelopeStructure(e), VaultError, name);
    assert.equal(isVaultEnvelope(e), false, name);
  }
});

test('b64decodeStrict accepts only canonical padded base64', () => {
  const bytes = crypto.randomBytes(32);
  const s = bytes.toString('base64');
  assert.ok(Buffer.from(b64decodeStrict(s)).equals(bytes));
  assert.equal(Buffer.from(b64decodeStrict('A'.repeat(43) + '=')).length, 32);
  for (const bad of [s.replace(/=$/, ''), s + '=', ' ' + s, s.replace('=', '%'), 'A'.repeat(42) + 'B=', null, 42]) {
    assert.equal(b64decodeStrict(bad), null, String(bad));
  }
});

test('parseVaultEnvelope parses valid JSON and enforces type and size limits', () => {
  const { envelope } = makeVault();
  assert.deepEqual(parseVaultEnvelope(JSON.stringify(envelope)), envelope);
  assert.throws(() => parseVaultEnvelope('{not json'), /not valid JSON/);
  assert.throws(() => parseVaultEnvelope(Buffer.from('{}')), /must be text/);
  const padded = JSON.stringify({ ...envelope, pad: 'x'.repeat(MAX_ENVELOPE_BYTES) });
  assert.throws(() => parseVaultEnvelope(padded), code('ENVELOPE_TOO_LARGE'));
});

test('verifyVault reports which path reproduces the expected A (true/false/null) and rejects bad config', () => {
  const { prfOutput, recoveryKey, envelope, opts } = makeVault();
  assert.deepEqual(verifyVault(envelope, { ...opts, prfOutput, recoveryKey }), { passkey: true, recovery: true });
  assert.deepEqual(verifyVault(envelope, { ...opts, prfOutput: crypto.randomBytes(32), recoveryKey }), { passkey: false, recovery: true });
  assert.deepEqual(verifyVault(envelope, { ...opts, recoveryKey: crypto.randomBytes(32) }), { passkey: null, recovery: false });
  assert.deepEqual(verifyVault(envelope, opts), { passkey: null, recovery: null });
  assert.throws(() => verifyVault(envelope, { ...opts, expectedOwner: undefined, prfOutput }), code('BAD_INPUT'));
});

test('GCM: unauthenticated plaintext returned by update() is zeroed when final() rejects the tag', () => {
  const key = crypto.randomBytes(32); const iv = crypto.randomBytes(12); const plaintext = crypto.randomBytes(32);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(plaintext), c.final()]);
  const tag = c.getAuthTag();

  const recording = (authTag) => {
    const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
    d.setAuthTag(authTag);
    const seen = [];
    return { seen, decipher: { update: (x) => { const out = d.update(x); seen.push(out); return out; }, final: () => { const out = d.final(); seen.push(out); return out; } } };
  };

  const bad = recording(Buffer.alloc(16));
  assert.throws(() => drainAuthenticatedDecipher(bad.decipher, ct), code('DECRYPT_FAILED'));
  assert.equal(bad.seen[0].length, 32, 'update() did hand back unauthenticated bytes');
  assert.ok(bad.seen[0].every((b) => b === 0), 'and they were zeroed');

  const good = recording(tag);
  const out = drainAuthenticatedDecipher(good.decipher, ct);
  assert.ok(out.equals(plaintext));
  assert.ok(good.seen.every((chunk) => chunk.every((b) => b === 0)), 'intermediate chunks zeroed on success too');
});

test('recoveryKeysEqual requires both keys to be exactly 32 bytes', () => {
  const k = newRecoveryKey();
  assert.equal(k.length, 32);
  assert.ok(recoveryKeysEqual(k, Buffer.from(k)));
  assert.ok(recoveryKeysEqual(k, new Uint8Array(k)));
  assert.ok(!recoveryKeysEqual(k, newRecoveryKey()));
  assert.ok(!recoveryKeysEqual(Buffer.alloc(0), Buffer.alloc(0)), 'two empty buffers are not equal keys');
  const k16 = crypto.randomBytes(16);
  assert.ok(!recoveryKeysEqual(k16, Buffer.from(k16)), 'equal but short keys are rejected');
  assert.ok(!recoveryKeysEqual(k, 'not-bytes'));
});
