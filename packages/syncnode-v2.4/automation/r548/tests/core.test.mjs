import test from 'node:test';
import assert from 'node:assert/strict';
import {
  operationsFor,
  planPermissions,
  validateUnsigned,
  deepLink,
  validateCallback,
  checkUsdtPolicy,
  OWNER,
  evidenceSkeleton,
} from '../core.mjs';

const signer = 'TSignerExample';
const base = {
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

test('bitmap contract type 31', () => assert.equal(operationsFor([31]).slice(6, 8), '80'));
test('preserve permissions', () => {
  const p = planPermissions(base, signer);
  assert.deepEqual(p.owner, base.owner_permission);
  assert.deepEqual(p.actives[0], base.active_permission[0]);
  assert.equal(p.actives[1].keys[0].address, signer);
});
test('reject ambiguous id', () => assert.throws(
  () => planPermissions({ ...base, active_permission: [...base.active_permission, base.active_permission[0]] }, signer),
  /EXPECTED_ID/,
));
test('reject full slots', () => assert.throws(
  () => planPermissions({ ...base, active_permission: Array(8).fill(base.active_permission[0]) }, signer),
  /ACTIVE_LIMIT/,
));
test('transaction gate', () => {
  const p = planPermissions(base, signer);
  const ownerHex = `41${'ab'.repeat(20)}`;
  const tx = {
    txID: 'a'.repeat(64),
    raw_data: {
      contract: [{
        type: 'AccountPermissionUpdateContract',
        parameter: { value: { owner_address: ownerHex, owner: p.owner, actives: p.actives } },
      }],
    },
  };
  assert.equal(validateUnsigned(tx, ownerHex, { permissions: p }), true);
  tx.raw_data.contract[0].parameter.value.actives = [];
  assert.throws(() => validateUnsigned(tx, ownerHex, { permissions: p }), /ACTIVES_CHANGED/);
});
test('deep link contains official fields', () => {
  const url = deepLink({ origin: 'https://example.com', actionId: 'id', tx: { txID: 'a'.repeat(64) } });
  const p = JSON.parse(decodeURIComponent(url.split('param=')[1]));
  assert.equal(p.signType, 'signTransaction');
  assert.equal(p.actionId, 'id');
  assert.equal(p.chainId, '0xcd8690dc');
});
test('callback is strictly correlated', () => {
  assert.equal(validateCallback({ actionId: 'a', code: 0, successful: true, transactionHash: 'b' }, 'a', 'b'), true);
  assert.throws(
    () => validateCallback({ actionId: 'a', code: 0, successful: true, transactionHash: 'x' }, 'a', 'b'),
    /TXID_MISMATCH/,
  );
});
test('policy denies unauthorized recipient', () => assert.throws(
  () => checkUsdtPolicy(
    { contract: 'c', recipient: 'x', amount: '1', permissionId: 3 },
    { contract: 'c', recipients: ['y'], maxBaseUnits: '100', expiresAt: '2099-01-01' },
  ),
  /POLICY_DENIED/,
));
test('policy accepts approved transfer', () => assert.equal(
  checkUsdtPolicy(
    { contract: 'c', recipient: 'y', amount: '1', permissionId: 3 },
    { contract: 'c', recipients: ['y'], maxBaseUnits: '100', expiresAt: '2099-01-01' },
  ),
  true,
));
test('evidence skeleton never claims production success', () => {
  const e = evidenceSkeleton({ actionId: 'x' });
  assert.equal(e.PRODUCTION_E2E_SUCCESS, false);
  assert.equal(e.v3KeystoreHandoff, false);
  assert.equal(e.chainSuccess, false);
});
