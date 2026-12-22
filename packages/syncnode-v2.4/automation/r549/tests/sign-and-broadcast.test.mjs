import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Wallet, SigningKey, computeAddress } from 'ethers';
import { NILE_USDT } from '../../../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import { usdtTransferCalldata } from '../../../../sync-node-tron/scripts/native-permission-core.mjs';
import {
  APPROVE_TOKEN,
  assertBroadcastGates,
  assertOperatorBindingConfirm,
  signAndBroadcastUsdt,
} from '../sign-and-broadcast.mjs';
import { recoverSignerHex41FromDigest } from '../probe-signer.mjs';

const require = createRequire(new URL('../../../../sync-node-tron/package.json', import.meta.url));
const { TronWeb } = require('tronweb');
const { ethers } = require('ethers');

const OWNER = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const OWNER_HEX = TronWeb.address.toHex(OWNER).toLowerCase();

function mockSignerFromPrivateKey(privateKeyHex) {
  const key = privateKeyHex.replace(/^0x/i, '').toLowerCase();
  const sk = new SigningKey('0x' + key);
  const hex41 = ('41' + computeAddress(sk.publicKey).slice(2)).toLowerCase();
  const base58 = TronWeb.address.fromHex(hex41);
  return {
    address: hex41,
    base58,
    engine: 'ethers',
    async signDigest(txID) {
      return sk.sign('0x' + txID).serialized.slice(2).toLowerCase();
    },
  };
}

function accountFor(signerHex) {
  return {
    address: OWNER_HEX,
    owner_permission: {
      permission_name: 'owner', threshold: 1,
      keys: [{ address: OWNER_HEX, weight: 1 }],
    },
    active_permission: [
      {
        type: 2, id: 2, permission_name: 'active', threshold: 1,
        operations: '7fff1fc0033e0000000000000000000000000000000000000000000000000000',
        keys: [{ address: OWNER_HEX, weight: 1 }],
      },
      {
        type: 2, id: 3, permission_name: 'business', threshold: 1,
        operations: '0000008000000000000000000000000000000000000000000000000000000000',
        keys: [{ address: signerHex, weight: 1 }],
      },
    ],
  };
}

function mockUnsignedTx({ signerHex, nowMs = Date.now(), amount = 1n }) {
  const data = usdtTransferCalldata({ toHex41: signerHex, amount }).slice(2);
  const raw_data = {
    fee_limit: 100_000_000,
    timestamp: nowMs,
    expiration: nowMs + 120_000,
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
  return { txID, raw_data, raw_data_hex };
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
  };
}

test('assertBroadcastGates requires V25_ALLOW_BROADCAST and exact approve token', () => {
  assert.throws(() => assertBroadcastGates({ env: {} }), (e) => e.code === 'BROADCAST_DISABLED');
  assert.throws(
    () => assertBroadcastGates({ env: { V25_ALLOW_BROADCAST: 'true', R549_APPROVE_BROADCAST: 'true' } }),
    (e) => e.code === 'OPERATOR_CONFIRM_REQUIRED',
  );
  assert.deepEqual(
    assertBroadcastGates({ env: { V25_ALLOW_BROADCAST: 'true', R549_APPROVE_BROADCAST: APPROVE_TOKEN } }),
    { broadcastEnabled: true, approveToken: APPROVE_TOKEN },
  );
});

test('assertOperatorBindingConfirm requires matching recipient and amount', () => {
  assert.throws(
    () => assertOperatorBindingConfirm({
      recipient: OWNER, amount: '1',
      confirmRecipient: '', confirmAmount: '',
    }),
    (e) => e.code === 'OPERATOR_CONFIRM_REQUIRED',
  );
  assert.throws(
    () => assertOperatorBindingConfirm({
      recipient: OWNER, amount: '1',
      confirmRecipient: OWNER, confirmAmount: '2',
    }),
    (e) => e.code === 'CONFIRM_MISMATCH',
  );
  assert.equal(
    assertOperatorBindingConfirm({
      recipient: OWNER, amount: '1',
      confirmRecipient: OWNER, confirmAmount: '1',
    }),
    true,
  );
});

test('signAndBroadcastUsdt refuses when broadcast gate is off', async () => {
  const mock = mockSignerFromPrivateKey(Wallet.createRandom().privateKey);
  const result = await signAndBroadcastUsdt({
    owner: OWNER,
    signer: mock.base58,
    recipient: mock.base58,
    amount: '1',
    approveBroadcast: APPROVE_TOKEN,
    confirmRecipient: mock.base58,
    confirmAmount: '1',
    broadcastEnabled: false,
  }, { env: {} });
  assert.equal(result.ok, false);
  assert.equal(result.errors[0]?.code, 'BROADCAST_DISABLED');
  assert.equal(result.broadcastAttempted, false);
  assert.equal(result.PRODUCTION_E2E_SUCCESS, false);
});

test('signAndBroadcastUsdt signs and broadcasts once when gates pass', async () => {
  const mock = mockSignerFromPrivateKey(Wallet.createRandom().privateKey);
  const nowMs = Date.now();
  const tx = mockUnsignedTx({ signerHex: mock.address, nowMs });
  const expected = {
    ownerHex41: OWNER_HEX,
    signerHex41: mock.address,
    tokenHex41: NILE_USDT,
    toHex41: mock.address,
    amount: '1',
    permissionId: 3,
    feeLimit: 100_000_000,
    txID: tx.txID,
  };
  const ledger = memLedger();
  const seenPath = path.join(os.tmpdir(), `r549-bcast-${tx.txID}.json`);
  let broadcastCalls = 0;

  const result = await signAndBroadcastUsdt(
    {
      owner: OWNER,
      signer: mock.base58,
      recipient: mock.base58,
      amount: '1',
      broadcastEnabled: true,
      approveBroadcast: APPROVE_TOKEN,
      confirmRecipient: mock.base58,
      confirmAmount: '1',
      nowMs,
      windowMs: 120_000,
      seenLedgerPath: seenPath,
      tx,
      expected,
    },
    {
      env: { V25_ALLOW_BROADCAST: 'true' },
      material: { expectedBase58: mock.base58, expectedHex41: mock.address, signerDir: null, keyFile: null },
      loadSigner: () => mock,
      skipSignWeight: true,
      ledgerIo: ledger.io,
      preview: async () => ({
        ok: true,
        readyForSign: true,
        binding: {
          owner: OWNER,
          signerS: mock.base58,
          recipient: mock.base58,
          contract: TronWeb.address.fromHex(NILE_USDT),
          contractHex41: NILE_USDT,
          amount: '1',
          feeLimitSun: 100_000_000,
          permissionId: 3,
          node: 'https://nile.trongrid.io',
        },
        unsignedTx: { txID: tx.txID, Permission_id: 3 },
        expected,
        preparedTx: tx,
        permissions: { fingerprint: 'fp', problems: [] },
        chainStatus: { status: 'NOT_FOUND' },
        errors: [],
      }),
      account: accountFor(mock.address),
      chain: {
        getAccount: async () => accountFor(mock.address),
        signWeight: async () => ({ result: {}, current_weight: 1, permission: { id: 3, threshold: 1 } }),
        broadcastOnce: async (signed) => {
          broadcastCalls += 1;
          assert.equal(signed.txID, tx.txID);
          assert.equal(signed.signature.length, 1);
          const rec = recoverSignerHex41FromDigest(signed.txID, signed.signature[0]);
          assert.equal(rec, mock.address);
          return { result: true, code: null, message: null };
        },
      },
    },
  );

  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.phase, 'R5.49_STEP_5');
  assert.equal(result.signed, true);
  assert.equal(result.broadcastEnabled, true);
  assert.equal(result.broadcastAttempted, true);
  assert.equal(result.broadcastAccepted, true);
  assert.equal(result.PRODUCTION_E2E_SUCCESS, false);
  assert.equal(broadcastCalls, 1);
  assert.equal(result.localSeen.recorded, 'broadcasted');
  assert.equal(result.signedTx.Permission_id, 3);
});

test('signAndBroadcastUsdt maps node refusal to BROADCAST_REJECTED', async () => {
  const mock = mockSignerFromPrivateKey(Wallet.createRandom().privateKey);
  const nowMs = Date.now();
  const tx = mockUnsignedTx({ signerHex: mock.address, nowMs });
  const expected = {
    ownerHex41: OWNER_HEX,
    signerHex41: mock.address,
    tokenHex41: NILE_USDT,
    toHex41: mock.address,
    amount: '1',
    permissionId: 3,
    feeLimit: 100_000_000,
    txID: tx.txID,
  };
  const ledger = memLedger();
  const result = await signAndBroadcastUsdt(
    {
      owner: OWNER,
      signer: mock.base58,
      recipient: mock.base58,
      amount: '1',
      broadcastEnabled: true,
      approveBroadcast: APPROVE_TOKEN,
      confirmRecipient: mock.base58,
      confirmAmount: '1',
      nowMs,
      seenLedgerPath: path.join(os.tmpdir(), `r549-rej-${tx.txID}.json`),
      tx,
      expected,
    },
    {
      env: { V25_ALLOW_BROADCAST: 'true' },
      material: { expectedBase58: mock.base58, expectedHex41: mock.address },
      loadSigner: () => mock,
      skipSignWeight: true,
      ledgerIo: ledger.io,
      preview: async () => ({
        ok: true, readyForSign: true,
        binding: { owner: OWNER, signerS: mock.base58, recipient: mock.base58, amount: '1', node: 'https://nile.trongrid.io' },
        unsignedTx: { txID: tx.txID }, expected, preparedTx: tx, errors: [],
      }),
      account: accountFor(mock.address),
      chain: {
        getAccount: async () => accountFor(mock.address),
        broadcastOnce: async () => ({ result: false, code: 'SIGERROR', message: 'bad sig' }),
      },
    },
  );
  assert.equal(result.ok, false);
  assert.equal(result.errors[0]?.code, 'BROADCAST_REJECTED');
  assert.equal(result.broadcastAttempted, true);
  assert.equal(result.broadcastAccepted, false);
  assert.equal(result.PRODUCTION_E2E_SUCCESS, false);
});

test('sign-and-broadcast source keeps PRODUCTION_E2E_SUCCESS false', async () => {
  const src = await readFile(new URL('../sign-and-broadcast.mjs', import.meta.url), 'utf8');
  assert.equal(/PRODUCTION_E2E_SUCCESS\s*[:=]\s*true/.test(src), false);
  assert.match(src, /PRODUCTION_E2E_SUCCESS:\s*false/);
  assert.match(src, /broadcastOnce/);
  assert.match(src, /I_CONFIRM_NILE_USDT_BROADCAST/);
});
