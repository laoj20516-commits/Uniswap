import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createR548Service } from '../service.mjs';
const owner = 'TURkt1DrJpL97drta3wPYdRLUjkHXXmUtg';
const signer = 'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi';
const tx = { txID: 'a'.repeat(64), raw_data: {} };
async function fixture(t, options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'owner-verify-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const context = { walletAddress: owner, signerAddress: signer, prepared: { fingerprint: 'current-permissions' } };
  let artifacts = 0;
  const service = createR548Service({ autoBindOwner: true, requireOwnerVerification: true,
    storePath: path.join(dir, 'tasks.json'), origin: 'https://example.com', signerAddress: signer,
    writeWalletConnectionArtifact: () => ({ file: 'callback.json' }),
    writeOwnerSignatureArtifact: ({ task }) => { artifacts++; assert.equal(task.evidence.ownerSignatureVerified, true); return { file: 'owner-proof.json' }; },
    prepareFromChain: async () => ({ tx, plan: { planHash: 'plan', signer }, skipValidateAgainstCorePlan: true, ownerValidationContext: context }),
    ...options });
  const binding = service.bindPhone({ address: owner, chainId: '0xcd8690dc' });
  const prepared = await service.prepareInDapp({ address: owner, bindingId: binding.bindingId });
  const payload = { actionId: prepared.actionId, address: owner, bindingId: binding.bindingId,
    signedTx: { ...tx, signature: ['fixture-not-a-real-signature'] } };
  return { service, payload, context, binding, artifacts: () => artifacts };
}
test('production verifier is required; collecting a signature alone cannot verify Owner', async t => {
  const service = createR548Service({ requireOwnerVerification: true, pinnedOwnerBase58: owner,
    prepareFromChain: async () => { assert.fail('Must not prepare without a verifier'); } });
  await assert.rejects(service.prepareInDapp({ address: owner }), { code: 'OWNER_VERIFIER_UNAVAILABLE' });
  assert.equal(service.health().ownerSignatureVerificationConfigured, false);
});
test('successful adapter verification records separate proof without broadcast', async t => {
  let received;
  const f = await fixture(t, { verifySignedOwner: async args => { received = args; return args.signedTx; } });
  const out = await f.service.acceptSignedTx(f.payload);
  assert.deepEqual(received.context, f.context);
  assert.equal(out.evidence.ownerSignatureVerified, true);
  assert.equal(out.status, 'OWNER_SIGNATURE_VERIFIED');
  assert.equal(out.broadcastPerformed, false);
  assert.equal(out.PRODUCTION_E2E_SUCCESS, false);
  assert.equal(f.artifacts(), 1);
});
test('adapter refusal leaves task and proof unverified', async t => {
  const f = await fixture(t, { verifySignedOwner: async () => { throw Error('SIGNATURE_THRESHOLD_NOT_MET'); } });
  await assert.rejects(f.service.acceptSignedTx(f.payload), /SIGNATURE_THRESHOLD_NOT_MET/);
  assert.equal(f.artifacts(), 0);
  assert.equal(f.service.status(f.payload.actionId).evidence.ownerSignatureVerified, false);
});
test('verifier returning another transaction cannot commit', async t => {
  const f = await fixture(t, { verifySignedOwner: async () => ({ txID: 'b'.repeat(64) }) });
  await assert.rejects(f.service.acceptSignedTx(f.payload), { code: 'OWNER_SIGNATURE_VERIFICATION_FAILED' });
  assert.equal(f.artifacts(), 0);
});
test('account switch while verification is pending prevents committing proof', async t => {
  let finish;
  const f = await fixture(t, { verifySignedOwner: () => new Promise(resolve => { finish = resolve; }) });
  const waiting = f.service.acceptSignedTx(f.payload);
  f.service.bindPhone({ address: 'TKo5BWRSFCgke7smxukkSxB2DoxsWHeKY3', chainId: '0xcd8690dc', previousBindingId: f.binding.bindingId });
  finish(f.payload.signedTx);
  await assert.rejects(waiting, { code: 'BINDING_EXPIRED' });
  assert.equal(f.artifacts(), 0);
});

test('missing server preparation context stops before asking wallet to sign', async t => {
  await assert.rejects(fixture(t, { verifySignedOwner: async args => args.signedTx,
    prepareFromChain: async () => ({ tx, plan: { planHash: 'plan', signer }, skipValidateAgainstCorePlan: true }) }),
  { code: 'OWNER_VALIDATION_CONTEXT_REQUIRED' });
});

test('HTTP signed endpoint awaits asynchronous production verification errors', async t => {
  const { default: express } = await import('express');
  const { createR548Router } = await import('../http.mjs');
  const f = await fixture(t, { verifySignedOwner: async () => { throw Object.assign(new Error('OWNER_SIGNATURE_VERIFICATION_FAILED'), { code: 'OWNER_SIGNATURE_VERIFICATION_FAILED' }); } });
  const app = express(); app.use(express.json());
  app.use(createR548Router({ service: f.service }).router);
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const response = await fetch(`http://127.0.0.1:${server.address().port}/in-dapp/signed`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(f.payload) });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, 'OWNER_SIGNATURE_VERIFICATION_FAILED');
  assert.equal(f.artifacts(), 0);
});
