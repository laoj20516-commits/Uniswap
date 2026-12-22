import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createR548Service } from '../service.mjs';
import { OWNER } from '../core.mjs';

const signer = 'TSignerExample';
const account = {
  owner_permission: { type: 0, keys: [{ address: OWNER, weight: 1 }], threshold: 1 },
  active_permission: [{
    id: 2,
    type: 2,
    permission_name: 'active',
    keys: [{ address: OWNER, weight: 1 }],
    threshold: 1,
    operations: 'ff'.repeat(32),
  }],
};

function tmpStore() {
  return path.join(os.tmpdir(), `r548-test-${Date.now()}-${Math.random().toString(16).slice(2)}.json`);
}

test('health stays probe mode without broadcast', () => {
  const storePath = tmpStore();
  const svc = createR548Service({ storePath, origin: 'https://example.com', pinnedOwnerBase58: OWNER, signerAddress: signer });
  const h = svc.health();
  assert.equal(h.ok, true);
  assert.equal(h.mode, 'SIGNATURE_ADAPTER_PROBE');
  assert.equal(h.broadcastEnabled, false);
  assert.equal(h.PRODUCTION_E2E_SUCCESS, false);
  assert.equal(h.v3KeystoreHandoff, false);
  try { fs.unlinkSync(storePath); } catch { /* ignore */ }
});

test('startAuthorize requires https origin and unsigned tx', async () => {
  const storePath = tmpStore();
  const svc = createR548Service({
    storePath,
    origin: 'http://localhost',
    pinnedOwnerBase58: OWNER,
    signerAddress: signer,
  });
  await assert.rejects(
    () => svc.startAuthorize({ account }),
    (e) => e.code === 'HTTPS_REQUIRED' || e.code === 'TX_REQUIRED',
  );
  try { fs.unlinkSync(storePath); } catch { /* ignore */ }
});

test('acceptSignedTx stores signature without broadcasting', async () => {
  const storePath = tmpStore();
  const svc = createR548Service({
    storePath,
    origin: 'https://example.com',
    pinnedOwnerBase58: OWNER,
    signerAddress: signer,
  });
  const plan = svc.createPlan({ account, signer, ownerAddress: OWNER });
  const ownerHex = `41${'ab'.repeat(20)}`;
  const tx = {
    txID: 'd'.repeat(64),
    raw_data: {
      contract: [{
        type: 'AccountPermissionUpdateContract',
        parameter: {
          value: {
            owner_address: ownerHex,
            owner: plan.permissions.owner,
            actives: plan.permissions.actives,
          },
        },
      }],
    },
  };
  const started = await svc.startAuthorize({ account, tx, ownerHex, signer });
  const accepted = svc.acceptSignedTx({
    actionId: started.actionId,
    address: OWNER,
    signedTx: { ...tx, signature: ['cd'.repeat(65)] },
    signMethod: 'tronWeb.trx.sign',
    broadcastAttempted: false,
  });
  assert.equal(accepted.ok, true);
  assert.equal(accepted.broadcastPerformed, false);
  assert.equal(accepted.evidence.signatureReceived, true);
  assert.equal(accepted.evidence.chainSuccess, false);
  assert.equal(accepted.PRODUCTION_E2E_SUCCESS, false);
  await assert.rejects(
    async () => svc.acceptSignedTx({
      actionId: started.actionId,
      address: OWNER,
      signedTx: { ...tx, signature: ['cd'.repeat(65)] },
      broadcastAttempted: true,
    }),
    (e) => e.code === 'BROADCAST_FORBIDDEN_FROM_CLIENT',
  );
  try { fs.unlinkSync(storePath); } catch { /* ignore */ }
});

test('startAuthorize + callback correlating txid', async () => {
  const storePath = tmpStore();
  const svc = createR548Service({
    storePath,
    origin: 'https://example.com',
    pinnedOwnerBase58: OWNER,
    signerAddress: signer,
  });
  const plan = svc.createPlan({ account, signer, ownerAddress: OWNER });
  const ownerHex = `41${'ab'.repeat(20)}`;
  const tx = {
    txID: 'b'.repeat(64),
    raw_data: {
      contract: [{
        type: 'AccountPermissionUpdateContract',
        parameter: {
          value: {
            owner_address: ownerHex,
            owner: plan.permissions.owner,
            actives: plan.permissions.actives,
          },
        },
      }],
    },
  };
  const started = await svc.startAuthorize({ account, tx, ownerHex, signer });
  assert.equal(started.accepted, true);
  assert.match(started.deepLink, /^tronlinkoutside:\/\//);
  assert.equal(started.evidence.PRODUCTION_E2E_SUCCESS, false);

  const cb = svc.handleCallback({
    actionId: started.actionId,
    code: 0,
    successful: true,
    transactionHash: started.txid,
  });
  assert.equal(cb.ok, true);
  assert.equal(cb.evidence.tronlinkCallbackAccepted, true);
  assert.equal(cb.evidence.chainSuccess, false);
  assert.equal(cb.evidence.ownerSignatureVerified, false);

  const st = svc.status(started.actionId);
  assert.equal(st.PRODUCTION_E2E_SUCCESS, false);
  try { fs.unlinkSync(storePath); } catch { /* ignore */ }
});
