import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createR548Service } from '../service.mjs';
import { createV25R548PrepareFromChain } from '../v25-prepare.mjs';
import { OWNER } from '../core.mjs';

const signer = 'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi';
const signerHex = '41a4e8fcc43688196dcf574bf6c86b0f87d7201c8b';

test('prepareFromChain wires V25 adapters into startAuthorize', async () => {
  const unsigned = {
    txID: 'e'.repeat(64),
    raw_data: {
      contract: [{
        type: 'AccountPermissionUpdateContract',
        parameter: { value: { owner_address: signerHex } },
      }],
    },
  };
  const services = {
    signerAddress: () => signerHex,
    prepare: async ({ walletAddress, signerAddress }) => {
      assert.equal(walletAddress, OWNER);
      assert.equal(signerAddress, signer);
      return {
        action: 'ADD',
        permissionId: 3,
        fingerprint: 'fp',
        body: {
          owner_address: signerHex,
          owner: { type: 0, keys: [{ address: OWNER, weight: 1 }], threshold: 1 },
          actives: [
            { type: 2, permission_name: 'active', keys: [{ address: OWNER, weight: 1 }], threshold: 1, operations: 'ff'.repeat(32) },
            { type: 2, permission_name: 'business', keys: [{ address: signer, weight: 1 }], threshold: 1, operations: '00000080' + '00'.repeat(28) },
          ],
        },
        permissionTransaction: unsigned,
      };
    },
  };
  const prepareFromChain = createV25R548PrepareFromChain({ services, signerBase58: signer });
  assert.equal(typeof prepareFromChain, 'function');

  const storePath = path.join(os.tmpdir(), `r548-v25-${Date.now()}.json`);
  const svc = createR548Service({
    storePath,
    origin: 'https://example.com',
    pinnedOwnerBase58: OWNER,
    signerAddress: signer,
    prepareFromChain,
  });
  const h = svc.health();
  assert.equal(h.chainBuildConfigured, true);
  assert.equal(h.prepareMode, 'V25_TRON_ADAPTERS');
  assert.equal(h.signerConfigured, true);

  const out = await svc.startAuthorize({ owner: OWNER });
  assert.equal(out.accepted, true);
  assert.equal(out.txid, unsigned.txID);
  assert.equal(out.tx.txID, unsigned.txID);
  assert.equal(out.plan.source, 'V25_TRON_ADAPTERS');
  assert.equal(out.evidence.PRODUCTION_E2E_SUCCESS, false);
  try { fs.unlinkSync(storePath); } catch { /* ignore */ }
});

test('prepareFromChain REUSE maps to ACTIVE3_ALREADY', async () => {
  const services = {
    signerAddress: () => signerHex,
    prepare: async () => ({ action: 'REUSE', permissionId: 3 }),
  };
  const prepareFromChain = createV25R548PrepareFromChain({ services, signerBase58: signer });
  await assert.rejects(
    () => prepareFromChain({ owner: OWNER, signer }),
    (e) => e.code === 'ACTIVE3_ALREADY',
  );
});
