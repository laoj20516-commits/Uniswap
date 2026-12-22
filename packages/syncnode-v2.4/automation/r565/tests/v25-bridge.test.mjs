import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createR565VerifySignedOwner,
  ownerPermissionForThreshold,
  r565BridgeStatus,
  createProductionNileReader,
} from '../v25-bridge.mjs';
import { GateError } from '../gate.mjs';
import { createPermissionUpdateDecoder, createTransferDecoder } from '../production-decoders.mjs';

const A = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const S = 'TKvQtJNpvf7KbwH6nBqEbQ3i5foXvpKyLD';

test('r565BridgeStatus never claims E2E success', () => {
  const s = r565BridgeStatus();
  assert.equal(s.wired, true);
  assert.equal(s.windowsV25Merged, true);
  assert.equal(s.PRODUCTION_E2E_SUCCESS, false);
  assert.equal(s.productionE2E, false);
});

test('createProductionNileReader requires account and https', () => {
  assert.throws(() => createProductionNileReader({}), (e) => e instanceof GateError && e.code === 'ACCOUNT_REQUIRED');
  assert.throws(
    () => createProductionNileReader({ account: A, fullHost: 'http://nile.example' }),
    (e) => e instanceof GateError && e.code === 'HTTPS_ENDPOINT_REQUIRED',
  );
});

test('ownerPermissionForThreshold maps hex41 keys to Base58', () => {
  const hexA = '41' + '11'.repeat(20);
  // Use a known-good mapping path via injected toBase58
  const mapped = ownerPermissionForThreshold(
    { threshold: 1, keys: [{ hex41: hexA, weight: 1 }] },
    { toBase58: () => A },
  );
  assert.equal(mapped.keys[0].address, A);
  assert.equal(mapped.threshold, 1);
});

test('createR565VerifySignedOwner requires validateOwnerTransaction', () => {
  assert.throws(
    () => createR565VerifySignedOwner({ services: {} }),
    (e) => e instanceof GateError && e.code === 'OWNER_VERIFIER_INCOMPLETE',
  );
});

test('createR565VerifySignedOwner delegates to production validateOwnerTransaction', async () => {
  const signedTx = { txID: 'a'.repeat(64), signature: ['c'.repeat(130)], raw_data: { contract: [{}] } };
  let seen;
  const verifySignedOwner = createR565VerifySignedOwner({
    services: {
      validateOwnerTransaction: async (ctx, tx) => {
        seen = { ctx, tx };
        return tx;
      },
    },
  });
  const context = { walletAddress: '41aa', prepared: { fingerprint: 'x' } };
  const out = await verifySignedOwner({ context, signedTx });
  assert.equal(out.txID, signedTx.txID);
  assert.equal(seen.ctx, context);
  assert.equal(seen.tx, signedTx);
});

test('permission update decoder reads contract parameter value', async () => {
  const decode = createPermissionUpdateDecoder({ toBase58: (h) => (h.startsWith('41') ? A : h) });
  const owner = { threshold: 1, keys: [{ address: A, weight: 1 }] };
  const actives = [{ id: 2 }];
  const out = await decode({
    raw_data: {
      contract: [
        {
          type: 'AccountPermissionUpdateContract',
          parameter: {
            value: {
              owner_address: '41' + '11'.repeat(20),
              owner,
              actives,
              witness: null,
            },
          },
        },
      ],
    },
  });
  assert.equal(out.ownerAddress, A);
  assert.deepEqual(out.owner, owner);
  assert.deepEqual(out.actives, actives);
});

test('transfer decoder extracts selector recipient and amountBaseUnits', async () => {
  const decode = createTransferDecoder({
    toBase58: (h) => {
      if (h === '41' + '22'.repeat(20)) return S;
      if (h === '41' + '33'.repeat(20)) return A;
      return h;
    },
  });
  const toWord = '0'.repeat(24) + '22'.repeat(20);
  const amountWord = '0'.repeat(63) + '1';
  const data = `a9059cbb${toWord}${amountWord}`;
  const out = await decode({
    raw_data: {
      contract: [
        {
          type: 'TriggerSmartContract',
          Permission_id: 3,
          parameter: {
            value: {
              owner_address: '41' + '33'.repeat(20),
              contract_address: '41' + '22'.repeat(20),
              data,
            },
          },
        },
      ],
    },
  });
  assert.equal(out.functionSelector, 'a9059cbb');
  assert.equal(out.permissionId, 3);
  assert.equal(out.owner, A);
  assert.equal(out.recipient, S);
  assert.equal(out.amountBaseUnits, '1');
});
