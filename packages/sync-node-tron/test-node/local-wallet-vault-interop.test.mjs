import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as nodeVault from '../scripts/local-wallet-vault.mjs';
import * as webVault from '../scripts/local-wallet-vault-browser.mjs';
import { syntheticPrf, OTHER_CRED_SECRET, CRED_SECRET, deriveOwner, TRUSTED, vaultParams, clone, flipCt, KAT_INPUTS } from './local-wallet-vault.fixtures.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const scriptsDir = path.join(here, '..', 'scripts');
const KAT = JSON.parse(fs.readFileSync(path.join(here, 'fixtures', 'local-wallet-vault-v1.kat.json'), 'utf8'));
const prf = syntheticPrf(CRED_SECRET);
const code = (c) => (err) => err instanceof nodeVault.VaultError && err.code === c;
const u8 = (b) => new Uint8Array(b);

function katOpts() {
  const k = KAT_INPUTS();
  return { k, opts: { trusted: { vaultId: k.vaultId, rpId: k.rpId, credentialId: k.credentialId }, deriveOwner, expectedOwner: k.expectedOwner } };
}

test('browser-side modules load without Node APIs (no node:*, require, Buffer or process)', () => {
  for (const file of [
    'local-wallet-vault-browser.mjs', 'local-wallet-vault-format.mjs', 'local-wallet-prf.mjs',
    'local-wallet-vault-setup-proof.mjs', 'local-wallet-setup-vault-page.mjs', 'local-wallet-tronlink-verify-page.mjs',
  ]) {
    const code = fs.readFileSync(path.join(scriptsDir, file), 'utf8').replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(code, /from\s+['"]node:/, `${file}: node:* import`);
    assert.doesNotMatch(code, /\brequire\s*\(/, `${file}: require()`);
    assert.doesNotMatch(code, /\bBuffer\b/, `${file}: Buffer`);
    assert.doesNotMatch(code, /\bprocess\./, `${file}: process`);
  }
});

test('KDF/AAD context bytes are pinned for format v1', () => {
  const binding = { vaultId: 'kat-vault-v1', rpId: 'localhost', credentialId: 'kat-credential' };
  assert.equal(new TextDecoder().decode(nodeVault.hkdfInfo(nodeVault.PURPOSE_PASSKEY, binding)), 'sync-node-tron\x1f1\x1fwrap-master-key\x1fkat-vault-v1\x1flocalhost\x1fkat-credential');
  assert.equal(new TextDecoder().decode(nodeVault.hkdfInfo(nodeVault.PURPOSE_RECOVERY, binding)), 'sync-node-tron\x1f1\x1frecover-wrap-master-key\x1fkat-vault-v1\x1flocalhost\x1fkat-credential');
  assert.equal(
    new TextDecoder().decode(nodeVault.gcmAad('privkey', binding)),
    '{"p":"sync-node-tron","v":1,"alg":"AES-256-GCM","label":"privkey","vaultId":"kat-vault-v1","rpId":"localhost","credentialId":"kat-credential"}',
  );
});

test('known-answer vector: Node and browser both unlock the frozen v1 envelope on both paths', async () => {
  const { k, opts } = katOpts();
  assert.ok(Buffer.from(nodeVault.envelopePrfInput(KAT)).equals(k.prfInput));
  const prfOut = prf(nodeVault.envelopePrfInput(KAT));

  assert.equal(nodeVault.unlockWithPasskey(KAT, prfOut, opts).privateKeyHex, k.privateKeyHex);
  assert.equal(nodeVault.unlockWithRecovery(KAT, k.recoveryKey, opts).privateKeyHex, k.privateKeyHex);
  assert.equal((await webVault.unlockWithPasskey(KAT, u8(prfOut), opts)).privateKeyHex, k.privateKeyHex);
  const viaWebRecovery = await webVault.unlockWithRecovery(KAT, u8(k.recoveryKey), opts);
  assert.equal(viaWebRecovery.privateKeyHex, k.privateKeyHex);
  assert.deepEqual(viaWebRecovery.owner, KAT.owner);

  const tampered = clone(KAT);
  flipCt(tampered.passkeyWrappedDek);
  assert.throws(() => nodeVault.unlockWithPasskey(tampered, prfOut, opts), code('DECRYPT_FAILED'));
  await assert.rejects(webVault.unlockWithPasskey(tampered, u8(prfOut), opts), code('DECRYPT_FAILED'));
});

test('Node-created envelope unlocks in the browser implementation (PRF re-evaluated on the stored input)', async () => {
  const p = vaultParams();
  const envelope = nodeVault.createVault(p);
  const opts = { trusted: { ...TRUSTED }, deriveOwner, expectedOwner: p.expectedOwner };
  const fresh = u8(p.prf(webVault.envelopePrfInput(envelope)));
  assert.equal((await webVault.unlockWithPasskey(envelope, fresh, opts)).privateKeyHex, p.privateKeyHex);
  assert.equal((await webVault.unlockWithRecovery(envelope, u8(p.recoveryKey), opts)).privateKeyHex, p.privateKeyHex);
});

test('browser-created envelope (plain Uint8Array inputs, async deriveOwner) unlocks in the Node implementation', async () => {
  const p = vaultParams();
  const asyncDerive = async (hex) => deriveOwner(hex);
  const seen = [];
  const envelope = await webVault.createVault({
    ...p, prfInput: u8(p.prfInput), prfOutput: u8(p.prfOutput), recoveryKey: u8(p.recoveryKey), deriveOwner: asyncDerive,
    evaluatePrf: async (input) => { seen.push(Buffer.from(input)); return u8(p.prf(input)); },
  });
  assert.ok(nodeVault.isVaultEnvelope(envelope));
  assert.ok(seen[0].equals(p.prfInput), 'browser self-check re-evaluated PRF on the stored input');
  assert.ok(Buffer.from(nodeVault.envelopePrfInput(envelope)).equals(p.prfInput), 'prfInput stored verbatim');

  const opts = { trusted: { ...TRUSTED }, deriveOwner, expectedOwner: p.expectedOwner };
  assert.equal(nodeVault.unlockWithPasskey(envelope, p.prf(nodeVault.envelopePrfInput(envelope)), opts).privateKeyHex, p.privateKeyHex);
  assert.equal(nodeVault.unlockWithRecovery(envelope, p.recoveryKey, opts).privateKeyHex, p.privateKeyHex);
});

test('browser createVault rejects a PRF that does not correspond to the stored input and a key that is not A', async () => {
  const p = vaultParams();
  await assert.rejects(webVault.createVault({ ...p, evaluatePrf: async (i) => u8(syntheticPrf(OTHER_CRED_SECRET)(i)) }), code('DECRYPT_FAILED'));
  await assert.rejects(webVault.createVault({ ...p, expectedOwner: { hex41: '41' + '00'.repeat(20) } }), code('OWNER_MISMATCH'));
  await assert.rejects(webVault.createVault({ ...p, expectedOwner: undefined }), code('BAD_INPUT'));
  await assert.rejects(webVault.createVault({ ...p, prfInput: crypto.randomBytes(16) }), /PRF input must be exactly 32 bytes/);
});

test('browser unlock enforces the same binding, owner and path-specific tamper rules as Node', async () => {
  const p = vaultParams();
  const envelope = nodeVault.createVault(p);
  const opts = { trusted: { ...TRUSTED }, deriveOwner, expectedOwner: p.expectedOwner };
  const prfOut = u8(p.prfOutput);

  await assert.rejects(webVault.unlockWithPasskey(envelope, prfOut, { ...opts, trusted: { ...TRUSTED, rpId: 'evil.example' } }), code('BINDING_MISMATCH'));
  await assert.rejects(webVault.unlockWithPasskey(envelope, prfOut, { ...opts, expectedOwner: undefined }), code('BAD_INPUT'));
  await assert.rejects(webVault.unlockWithPasskey(envelope, prfOut, { ...opts, deriveOwner: undefined }), code('BAD_INPUT'));
  await assert.rejects(webVault.unlockWithPasskey(envelope, prfOut, { ...opts, expectedOwner: { hex41: '41' + '00'.repeat(20) } }), code('OWNER_MISMATCH'));

  const ownerTampered = clone(envelope);
  ownerTampered.owner.hex41 = '41' + '22'.repeat(20);
  await assert.rejects(webVault.unlockWithPasskey(ownerTampered, prfOut, opts), code('ENVELOPE_OWNER_MISMATCH'));

  const recoveryBroken = clone(envelope);
  flipCt(recoveryBroken.recoveryWrappedDek);
  assert.deepEqual(
    await webVault.verifyVault(recoveryBroken, { ...opts, prfOutput: prfOut, recoveryKey: u8(p.recoveryKey) }),
    { passkey: true, recovery: false },
  );
  assert.deepEqual(await webVault.verifyVault(envelope, opts), { passkey: null, recovery: null });
});
