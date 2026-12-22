import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { NILE_USDT } from '../../../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {
  previewUsdtPreflight,
  readSeenLedger,
  recordSeenTxId,
} from '../preview-policy.mjs';
import { usdtTransferCalldata } from '../../../../sync-node-tron/scripts/native-permission-core.mjs';

const require = createRequire(new URL('../../../../sync-node-tron/package.json', import.meta.url));
const { TronWeb } = require('tronweb');
const { ethers } = require('ethers');

const OWNER = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const SIGNER = 'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi';
const OWNER_HEX = TronWeb.address.toHex(OWNER).toLowerCase();
const SIGNER_HEX = TronWeb.address.toHex(SIGNER).toLowerCase();

function accountFixture() {
  return {
    address: OWNER_HEX,
    owner_permission: {
      permission_name: 'owner',
      threshold: 1,
      keys: [{ address: OWNER_HEX, weight: 1 }],
    },
    active_permission: [
      {
        type: 2,
        id: 2,
        permission_name: 'active',
        threshold: 1,
        operations: '7fff1fc0033e0000000000000000000000000000000000000000000000000000',
        keys: [{ address: OWNER_HEX, weight: 1 }],
      },
      {
        type: 2,
        id: 3,
        permission_name: 'business',
        threshold: 1,
        operations: '0000008000000000000000000000000000000000000000000000000000000000',
        keys: [{ address: SIGNER_HEX, weight: 1 }],
      },
    ],
  };
}

function mockUnsignedTx({
  permissionId = 3,
  amount = 1n,
  toHex41 = SIGNER_HEX,
  nowMs = Date.now(),
  windowMs = 120_000,
  txID = null,
} = {}) {
  const data = usdtTransferCalldata({ toHex41, amount }).slice(2);
  const raw_data = {
    fee_limit: 100_000_000,
    timestamp: nowMs,
    expiration: nowMs + windowMs,
    contract: [{
      type: 'TriggerSmartContract',
      Permission_id: permissionId,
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
  // Minimal raw_data_hex carrying owner/token/calldata so checkNativeTransferTx passes.
  const raw_data_hex = OWNER_HEX + NILE_USDT + data + '00'.repeat(32);
  const id = txID || ethers.sha256('0x' + raw_data_hex).slice(2);
  return {
    txID: id,
    raw_data,
    raw_data_hex,
  };
}

function expectedOf(tx, amount = '1') {
  return {
    ownerHex41: OWNER_HEX,
    signerHex41: SIGNER_HEX,
    tokenHex41: NILE_USDT,
    toHex41: SIGNER_HEX,
    amount,
    permissionId: 3,
    feeLimit: 100_000_000,
    txID: tx.txID,
  };
}

function memLedger() {
  const store = new Map();
  return {
    io: {
      existsSync: (p) => store.has(p),
      readFileSync: (p) => {
        if (!store.has(p)) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
        return store.get(p);
      },
      writeFileSync: (p, data) => { store.set(p, data); },
      mkdirSync: () => {},
    },
    store,
  };
}

test('recordSeenTxId / readSeenLedger round-trip and protect broadcasted', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r549-seen-'));
  const file = path.join(dir, 'seen.json');
  const txID = 'ab'.repeat(32);
  recordSeenTxId(file, txID, { status: 'previewed', owner: OWNER, amount: '1' });
  assert.equal(readSeenLedger(file)[txID].status, 'previewed');
  recordSeenTxId(file, txID, { status: 'broadcasted', owner: OWNER, amount: '1' });
  assert.equal(readSeenLedger(file)[txID].status, 'broadcasted');
  const skip = recordSeenTxId(file, txID, { status: 'previewed' });
  assert.equal(skip.skipped, true);
  assert.equal(readSeenLedger(file)[txID].status, 'broadcasted');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('previewUsdtPreflight succeeds with injected chain + provided tx', async () => {
  const nowMs = Date.now();
  const tx = mockUnsignedTx({ nowMs });
  const ledger = memLedger();
  const seenPath = path.join(os.tmpdir(), `r549-seen-${tx.txID}.json`);
  const result = await previewUsdtPreflight(
    {
      owner: OWNER,
      signer: SIGNER,
      recipient: SIGNER,
      amount: '1',
      tx,
      expected: expectedOf(tx),
      nowMs,
      windowMs: 120_000,
      seenLedgerPath: seenPath,
    },
    {
      assertChain: false,
      account: accountFixture(),
      chain: {
        assertChain: async () => 3448148188,
        getAccount: async () => accountFixture(),
        chainStatus: async () => ({ status: 'NOT_FOUND' }),
      },
      ledgerIo: ledger.io,
    },
  );
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.phase, 'R5.49_STEP_4');
  assert.equal(result.readyForSign, true);
  assert.equal(result.policyPreview.ok, true);
  assert.equal(result.checks.policyPreviewOk, true);
  assert.equal(result.checks.permissionsStanding, true);
  assert.equal(result.checks.signingWindowOk, true);
  assert.equal(result.checks.notOnChain, true);
  assert.equal(result.checks.localNotBroadcasted, true);
  assert.equal(result.signed, false);
  assert.equal(result.broadcastAttempted, false);
  assert.equal(result.PRODUCTION_E2E_SUCCESS, false);
  assert.equal(result.localSeen.recorded, 'previewed');
});

test('previewUsdtPreflight denies when tx already SUCCESS on chain', async () => {
  const nowMs = Date.now();
  const tx = mockUnsignedTx({ nowMs });
  const ledger = memLedger();
  const result = await previewUsdtPreflight(
    {
      owner: OWNER,
      signer: SIGNER,
      recipient: SIGNER,
      amount: '1',
      tx,
      expected: expectedOf(tx),
      nowMs,
      seenLedgerPath: path.join(os.tmpdir(), `r549-seen-replay-${tx.txID}.json`),
    },
    {
      assertChain: false,
      account: accountFixture(),
      chain: {
        chainStatus: async () => ({ status: 'SUCCESS', blockNumber: 1 }),
      },
      ledgerIo: ledger.io,
      recordPreview: false,
    },
  );
  assert.equal(result.ok, false);
  assert.equal(result.errors[0]?.code, 'REPLAY_DENIED');
  assert.equal(result.readyForSign, false);
  assert.equal(result.PRODUCTION_E2E_SUCCESS, false);
});

test('previewUsdtPreflight denies expired signing window', async () => {
  const nowMs = Date.now();
  const tx = mockUnsignedTx({ nowMs: nowMs - 200_000, windowMs: 120_000 });
  const ledger = memLedger();
  const result = await previewUsdtPreflight(
    {
      owner: OWNER,
      signer: SIGNER,
      recipient: SIGNER,
      amount: '1',
      tx,
      expected: expectedOf(tx),
      nowMs,
      windowMs: 120_000,
      seenLedgerPath: path.join(os.tmpdir(), `r549-seen-win-${tx.txID}.json`),
    },
    {
      assertChain: false,
      account: accountFixture(),
      chain: {
        chainStatus: async () => ({ status: 'NOT_FOUND' }),
      },
      ledgerIo: ledger.io,
      recordPreview: false,
    },
  );
  assert.equal(result.ok, false);
  assert.ok(['WINDOW_EXPIRED', 'TX_CHECK_FAILED'].includes(result.errors[0]?.code));
  assert.equal(result.readyForSign, false);
});

test('previewUsdtPreflight denies when Active #3 standing broken', async () => {
  const nowMs = Date.now();
  const tx = mockUnsignedTx({ nowMs });
  const broken = accountFixture();
  broken.active_permission[1].keys[0].address = OWNER_HEX;
  const ledger = memLedger();
  const result = await previewUsdtPreflight(
    {
      owner: OWNER,
      signer: SIGNER,
      recipient: SIGNER,
      amount: '1',
      tx,
      expected: expectedOf(tx),
      nowMs,
      seenLedgerPath: path.join(os.tmpdir(), `r549-seen-perm-${tx.txID}.json`),
    },
    {
      assertChain: false,
      account: broken,
      chain: { chainStatus: async () => ({ status: 'NOT_FOUND' }) },
      ledgerIo: ledger.io,
      recordPreview: false,
    },
  );
  assert.equal(result.ok, false);
  assert.equal(result.errors[0]?.code, 'PERMISSIONS_CHANGED');
});

test('previewUsdtPreflight denies local broadcasted ledger', async () => {
  const nowMs = Date.now();
  const tx = mockUnsignedTx({ nowMs });
  const ledger = memLedger();
  const seenPath = path.join(os.tmpdir(), `r549-seen-local-${tx.txID}.json`);
  recordSeenTxId(seenPath, tx.txID, { status: 'broadcasted' }, ledger.io);
  const result = await previewUsdtPreflight(
    {
      owner: OWNER,
      signer: SIGNER,
      recipient: SIGNER,
      amount: '1',
      tx,
      expected: expectedOf(tx),
      nowMs,
      seenLedgerPath: seenPath,
    },
    {
      assertChain: false,
      account: accountFixture(),
      chain: { chainStatus: async () => ({ status: 'NOT_FOUND' }) },
      ledgerIo: ledger.io,
      recordPreview: false,
    },
  );
  assert.equal(result.ok, false);
  assert.equal(result.errors[0]?.code, 'REPLAY_DENIED');
});

test('preview-policy.mjs source has no broadcast / SUCCESS claim paths', async () => {
  const src = await readFile(new URL('../preview-policy.mjs', import.meta.url), 'utf8');
  assert.equal(/sendrawtransaction|broadcasttransaction|broadcastOnce|executeApprovedUsdt/i.test(src), false);
  assert.equal(/PRODUCTION_E2E_SUCCESS\s*[:=]\s*true/.test(src), false);
  assert.match(src, /checkUsdtPolicy/);
  assert.match(src, /checkNativeTransferTx/);
  assert.match(src, /chainStatus/);
  assert.match(src, /PRODUCTION_E2E_SUCCESS:\s*false/);
});
