import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { NILE_USDT } from '../../../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {
  buildUnsignedUsdtTransfer,
  defaultPolicy,
  normalizeBuildInput,
} from '../build-usdt-tx.mjs';

const require = createRequire(new URL('../../../../sync-node-tron/package.json', import.meta.url));
const { TronWeb } = require('tronweb');

const OWNER = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const SIGNER = 'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi';
const OWNER_HEX = TronWeb.address.toHex(OWNER).toLowerCase();
const SIGNER_HEX = TronWeb.address.toHex(SIGNER).toLowerCase();
const USDT_HEX = NILE_USDT;

function mockUnsignedTx({
  permissionId = 3,
  amount = 1n,
  toHex41 = SIGNER_HEX,
  txID = 'ab'.repeat(32),
} = {}) {
  const data = 'a9059cbb'
    + toHex41.slice(2).padStart(64, '0')
    + amount.toString(16).padStart(64, '0');
  return {
    txID,
    raw_data: {
      fee_limit: 100_000_000,
      contract: [{
        type: 'TriggerSmartContract',
        Permission_id: permissionId,
        parameter: {
          type_url: 'type.googleapis.com/protocol.TriggerSmartContract',
          value: {
            owner_address: OWNER_HEX,
            contract_address: USDT_HEX,
            call_value: 0,
            data,
          },
        },
      }],
    },
  };
}

test('normalizeBuildInput binds Nile USDT, permissionId=3, and policy', () => {
  const cfg = normalizeBuildInput({
    owner: OWNER,
    signer: SIGNER,
    recipient: SIGNER,
    amount: '1',
  });
  assert.equal(cfg.tokenHex41, NILE_USDT);
  assert.equal(cfg.permissionId, 3);
  assert.equal(cfg.amount, '1');
  assert.equal(cfg.recipientBase58, SIGNER);
  assert.equal(cfg.policy.contract, TronWeb.address.fromHex(NILE_USDT));
});

test('normalizeBuildInput denies recipient outside policy', () => {
  assert.throws(
    () => normalizeBuildInput({
      owner: OWNER,
      signer: SIGNER,
      recipient: SIGNER,
      amount: '1',
      policy: defaultPolicy({
        recipientBase58: OWNER,
        maxBaseUnits: '1000000',
      }),
    }),
    (e) => e.code === 'POLICY_DENIED',
  );
});

test('normalizeBuildInput denies amount over max', () => {
  assert.throws(
    () => normalizeBuildInput({
      owner: OWNER,
      signer: SIGNER,
      recipient: SIGNER,
      amount: '1000001',
      policy: defaultPolicy({
        recipientBase58: SIGNER,
        maxBaseUnits: '1000000',
      }),
    }),
    (e) => e.code === 'AMOUNT_DENIED',
  );
});

test('buildUnsignedUsdtTransfer succeeds with injected prepare (no broadcast)', async () => {
  const tx = mockUnsignedTx();
  const result = await buildUnsignedUsdtTransfer(
    {
      owner: OWNER,
      signer: SIGNER,
      recipient: SIGNER,
      amount: '1',
    },
    {
      prepare: async () => ({
        tx,
        expected: {
          ownerHex41: OWNER_HEX,
          signerHex41: SIGNER_HEX,
          tokenHex41: USDT_HEX,
          toHex41: SIGNER_HEX,
          amount: '1',
          permissionId: 3,
          feeLimit: 100_000_000,
          txID: tx.txID,
        },
        broadcast: false,
        chainVerified: false,
      }),
      createChainImpl: () => {
        throw new Error('createChain must not run when prepare is injected');
      },
    },
  );
  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
  assert.equal(result.phase, 'R5.49_STEP_3');
  assert.equal(result.signed, false);
  assert.equal(result.broadcastEnabled, false);
  assert.equal(result.broadcastAttempted, false);
  assert.equal(result.PRODUCTION_E2E_SUCCESS, false);
  assert.equal(result.unsignedTx.Permission_id, 3);
  assert.equal(result.unsignedTx.type, 'TriggerSmartContract');
  assert.equal(result.unsignedTx.txID, tx.txID);
  assert.equal(result.unsignedTx.dataPrefix, 'a9059cbb');
  assert.equal(result.checks.builtPermissionId, true);
  assert.equal(result.checks.noSignature, true);
  assert.equal(result.checks.tokenIsNileUsdt, true);
  assert.equal(result.checks.broadcastFalse, true);
});

test('buildUnsignedUsdtTransfer fails when Permission_id is not 3', async () => {
  const tx = mockUnsignedTx({ permissionId: 2 });
  const result = await buildUnsignedUsdtTransfer(
    { owner: OWNER, signer: SIGNER, recipient: SIGNER, amount: '1' },
    {
      prepare: async () => ({
        tx,
        expected: {
          ownerHex41: OWNER_HEX,
          signerHex41: SIGNER_HEX,
          tokenHex41: USDT_HEX,
          toHex41: SIGNER_HEX,
          amount: '1',
          permissionId: 2,
          feeLimit: 100_000_000,
          txID: tx.txID,
        },
        broadcast: false,
      }),
    },
  );
  assert.equal(result.ok, false);
  assert.equal(result.errors[0]?.code, 'TX_CHECK_FAILED');
  assert.equal(result.PRODUCTION_E2E_SUCCESS, false);
  assert.equal(result.broadcastAttempted, false);
});

test('buildUnsignedUsdtTransfer maps prepare errors to BUILD_FAILED', async () => {
  const result = await buildUnsignedUsdtTransfer(
    { owner: OWNER, signer: SIGNER, recipient: SIGNER, amount: '1' },
    {
      prepare: async () => {
        throw new Error('Node did not build the call');
      },
    },
  );
  assert.equal(result.ok, false);
  assert.equal(result.errors[0]?.code, 'BUILD_FAILED');
  assert.equal(result.PRODUCTION_E2E_SUCCESS, false);
});

test('build-usdt-tx.mjs source has no broadcast / SUCCESS claim paths', async () => {
  const src = await readFile(new URL('../build-usdt-tx.mjs', import.meta.url), 'utf8');
  assert.equal(/sendrawtransaction|broadcasttransaction|broadcastOnce|executeApprovedUsdt/i.test(src), false);
  assert.equal(/PRODUCTION_E2E_SUCCESS\s*[:=]\s*true/.test(src), false);
  assert.match(src, /prepareProxyTransfer/);
  assert.match(src, /checkUsdtPolicy/);
  assert.match(src, /PRODUCTION_E2E_SUCCESS:\s*false/);
});
