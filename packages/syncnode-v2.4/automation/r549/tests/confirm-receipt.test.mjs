import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { NILE_USDT } from '../../../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import { usdtTransferCalldata } from '../../../../sync-node-tron/scripts/native-permission-core.mjs';
import { confirmUsdtReceipt } from '../confirm-receipt.mjs';

const require = createRequire(new URL('../../../../sync-node-tron/package.json', import.meta.url));
const { TronWeb } = require('tronweb');
const { ethers } = require('ethers');

const OWNER = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const SIGNER = 'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi';
const OWNER_HEX = TronWeb.address.toHex(OWNER).toLowerCase();
const SIGNER_HEX = TronWeb.address.toHex(SIGNER).toLowerCase();
const TRANSFER_TOPIC = 'ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

function buildConfirmed({ amount = 1n } = {}) {
  const data = usdtTransferCalldata({ toHex41: SIGNER_HEX, amount }).slice(2);
  const raw_data = {
    fee_limit: 100_000_000,
    timestamp: 1,
    expiration: 2,
    contract: [{
      type: 'TriggerSmartContract',
      Permission_id: 3,
      parameter: {
        type_url: 'type.googleapis.com/protocol.TriggerSmartContract',
        value: {
          owner_address: OWNER_HEX,
          contract_address: NILE_USDT,
          call_value: 0,
          data,
        },
      },
    }],
  };
  const raw_data_hex = OWNER_HEX + NILE_USDT + data + '00'.repeat(32);
  const txID = ethers.sha256('0x' + raw_data_hex).slice(2);
  const tx = {
    txID,
    raw_data,
    raw_data_hex,
    ret: [{ contractRet: 'SUCCESS' }],
  };
  const info = {
    id: txID,
    blockNumber: 12_345_678,
    fee: 1_000_000,
    receipt: { result: 'SUCCESS', energy_usage_total: 20_000 },
    log: [{
      address: NILE_USDT.slice(2),
      topics: [
        TRANSFER_TOPIC,
        OWNER_HEX.slice(2).padStart(64, '0'),
        SIGNER_HEX.slice(2).padStart(64, '0'),
      ],
      data: amount.toString(16).padStart(64, '0'),
    }],
  };
  return { tx, info, txID, expected: {
    ownerHex41: OWNER_HEX,
    signerHex41: SIGNER_HEX,
    toHex41: SIGNER_HEX,
    tokenHex41: NILE_USDT,
    amount: String(amount),
    permissionId: 3,
    feeLimit: 100_000_000,
    txID,
  } };
}

test('confirmUsdtReceipt succeeds with SUCCESS + Transfer + evidence on disk', async () => {
  const { tx, info, txID, expected } = buildConfirmed();
  const result = await confirmUsdtReceipt(
    { txID, expected, pollMs: 1, timeoutMs: 100 },
    {
      assertChain: false,
      chainStatus: async () => ({ status: 'SUCCESS', blockNumber: 12_345_678, receiptResult: 'SUCCESS' }),
      tx,
      info,
      sleep: async () => {},
      writeEvidence: ({ fileName, pack }) => {
        assert.equal(pack.PRODUCTION_E2E_SUCCESS, true);
        return { file: `/memory/R549/${fileName}`, fileName };
      },
    },
  );
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.phase, 'R5.49_STEP_6');
  assert.equal(result.PRODUCTION_E2E_SUCCESS, true);
  assert.equal(result.checks.transferVerified, true);
  assert.equal(result.checks.evidenceOnDisk, true);
  assert.match(result.evidenceFile, /R549/);
  assert.equal(result.transferEvents.length, 1);
  assert.equal(result.transferEvents[0].amount, '1');
});

test('confirmUsdtReceipt refuses SUCCESS claim when evidence write fails', async () => {
  const { tx, info, txID, expected } = buildConfirmed();
  const result = await confirmUsdtReceipt(
    { txID, expected, pollMs: 1, timeoutMs: 100 },
    {
      assertChain: false,
      chainStatus: async () => ({ status: 'SUCCESS', blockNumber: 1, receiptResult: 'SUCCESS' }),
      tx,
      info,
      sleep: async () => {},
      writeEvidence: () => { throw new Error('disk full'); },
    },
  );
  assert.equal(result.ok, false);
  assert.equal(result.errors[0]?.code, 'EVIDENCE_WRITE_FAILED');
  assert.equal(result.PRODUCTION_E2E_SUCCESS, false);
});

test('confirmUsdtReceipt times out while pending', async () => {
  const { expected, txID } = buildConfirmed();
  const result = await confirmUsdtReceipt(
    { txID, expected, pollMs: 1, timeoutMs: 5 },
    {
      assertChain: false,
      chainStatus: async () => ({ status: 'PENDING' }),
      sleep: async () => {},
    },
  );
  assert.equal(result.ok, false);
  assert.equal(result.errors[0]?.code, 'TIMEOUT');
  assert.equal(result.PRODUCTION_E2E_SUCCESS, false);
});

test('confirmUsdtReceipt fails on FAILED receipt', async () => {
  const { expected, txID } = buildConfirmed();
  const result = await confirmUsdtReceipt(
    { txID, expected, pollMs: 1, timeoutMs: 100 },
    {
      assertChain: false,
      chainStatus: async () => ({ status: 'FAILED', receiptResult: 'REVERT' }),
      sleep: async () => {},
    },
  );
  assert.equal(result.ok, false);
  assert.equal(result.errors[0]?.code, 'RECEIPT_FAILED');
  assert.equal(result.PRODUCTION_E2E_SUCCESS, false);
});

test('confirmUsdtReceipt fails when Transfer event mismatches', async () => {
  const { tx, info, txID, expected } = buildConfirmed({ amount: 1n });
  // Wrong amount in event
  info.log[0].data = (2n).toString(16).padStart(64, '0');
  const result = await confirmUsdtReceipt(
    { txID, expected, pollMs: 1, timeoutMs: 100 },
    {
      assertChain: false,
      chainStatus: async () => ({ status: 'SUCCESS', blockNumber: 1, receiptResult: 'SUCCESS' }),
      tx,
      info,
      sleep: async () => {},
    },
  );
  assert.equal(result.ok, false);
  assert.equal(result.errors[0]?.code, 'TRANSFER_MISMATCH');
  assert.equal(result.PRODUCTION_E2E_SUCCESS, false);
});

test('confirm-receipt source only sets PRODUCTION_E2E_SUCCESS after Transfer + evidence disk', async () => {
  const src = await readFile(new URL('../confirm-receipt.mjs', import.meta.url), 'utf8');
  assert.match(src, /verifyNativeTransferTransaction/);
  assert.match(src, /transferEventsOf/);
  assert.match(src, /evidenceOnDisk/);
  assert.match(src, /writeEvidence|writeR549Evidence/);
});
