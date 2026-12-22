import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NILE_USDT } from '../../../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import { SERVER_MANAGED_MODE } from '../modes.mjs';
import { LIVE_APPROVE_TOKEN, assertLiveBroadcastGates } from '../live-gates.mjs';
import { createLiveChainApi } from '../live-chain.mjs';
import { runServerManagedLiveLoop } from '../live-loop.mjs';
import { mountR563Api } from '../http.mjs';
import { transferFromCalldata } from '../calldata.mjs';

const OWNER = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const SIGNER = 'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi';

const plan = {
  network: 'nile',
  mode: SERVER_MANAGED_MODE,
  owner: OWNER,
  spender: SIGNER,
  recipient: OWNER,
  token: NILE_USDT,
  amount: '1',
};

function mockLiveApi({ amount = 1n } = {}) {
  let allowance = 0n;
  let n = 0;
  const txid = () => (++n).toString(16).padStart(64, '0');
  return createLiveChainApi({
    readAllowance: async () => allowance,
    buildApproveTx: async () => ({ txID: txid() }),
    buildTransferFromTx: async () => ({ txID: txid() }),
    signApprove: async (tx) => tx,
    signTransferFrom: async (tx) => tx,
    broadcastOnce: async () => ({ result: true }),
    waitReceipt: async ({ kind }) => {
      if (kind === 'APPROVE') allowance = amount;
      if (kind === 'TRANSFER_FROM') allowance = 0n;
      return { status: 'SUCCESS', ok: true };
    },
  });
}

test('should refuse live loop without broadcast gate', async () => {
  assert.throws(
    () => assertLiveBroadcastGates({ broadcastEnabled: false, env: {} }),
    (e) => e.code === 'BROADCAST_DISABLED',
  );
});

test('should refuse live loop without confirm token', async () => {
  assert.throws(
    () => assertLiveBroadcastGates({ broadcastEnabled: true, approveBroadcast: 'yes', env: {} }),
    (e) => e.code === 'OPERATOR_CONFIRM_REQUIRED',
  );
});

test('should encode transferFrom even when recipient equals owner', () => {
  const data = transferFromCalldata({ from: OWNER, to: OWNER, amount: 1n });
  assert.match(data, /^0x23b872dd/i);
});

test('should complete live loop and set PRODUCTION_E2E_SUCCESS only with evidence', async () => {
  const files = new Map();
  const out = await runServerManagedLiveLoop({
    plan,
    api: mockLiveApi(),
    broadcastEnabled: true,
    approveBroadcast: LIVE_APPROVE_TOKEN,
    confirmOwner: OWNER,
    confirmSpender: SIGNER,
    confirmRecipient: OWNER,
    confirmAmount: '1',
    writeEvidence: ({ fileName, pack }) => {
      const file = `/memory/R563/${fileName}`;
      files.set(file, pack);
      return { file, fileName };
    },
  });
  assert.match(out.approval, /^[0-9a-f]{64}$/);
  assert.match(out.transfer, /^[0-9a-f]{64}$/);
  assert.equal(out.realTransaction, true);
  assert.equal(out.PRODUCTION_E2E_SUCCESS, true);
  assert.equal(files.size, 1);
  assert.equal([...files.values()][0].PRODUCTION_E2E_SUCCESS, true);
});

test('should mount live run behind confirm token on V2.5', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'r563-live-'));
  const app = express();
  app.use(express.json());
  mountR563Api(app, {
    dataDir: dir,
    onlyKeys: () => {},
    getSignerAddress: () => SIGNER,
    broadcastEnabled: true,
    createLiveChainApi: () => mockLiveApi(),
    writeEvidence: ({ fileName, pack }) => ({ file: `/memory/${fileName}`, fileName, pack }),
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const { port } = server.address();
  const call = (body) => fetch(`http://127.0.0.1:${port}/api/r563/managed/run`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  try {
    const denied = await call({
      network: 'nile',
      mode: SERVER_MANAGED_MODE,
      owner: OWNER,
      spender: SIGNER,
      recipient: OWNER,
      token: NILE_USDT,
      amount: '1',
    });
    assert.equal(denied.status, 403);
    const allowed = await call({
      network: 'nile',
      mode: SERVER_MANAGED_MODE,
      owner: OWNER,
      spender: SIGNER,
      recipient: OWNER,
      token: NILE_USDT,
      amount: '1',
      approveBroadcast: LIVE_APPROVE_TOKEN,
      confirmOwner: OWNER,
      confirmSpender: SIGNER,
      confirmRecipient: OWNER,
      confirmAmount: '1',
    });
    const json = await allowed.json();
    assert.equal(allowed.status, 200);
    assert.equal(json.PRODUCTION_E2E_SUCCESS, true);
    assert.equal(json.realTransaction, true);
  } finally {
    await new Promise((r) => server.close(r));
    rmSync(dir, { recursive: true, force: true });
  }
});

test('R5.63 keeps success false when the evidence writer returns no file', async () => {
  const result = await runServerManagedLiveLoop({
    plan,
    api: mockLiveApi(),
    broadcastEnabled: true,
    approveBroadcast: LIVE_APPROVE_TOKEN,
    confirmOwner: OWNER,
    confirmSpender: SIGNER,
    confirmRecipient: OWNER,
    confirmAmount: '1',
    writeEvidence: () => ({ file: null }),
  });
  assert.equal(result.evidenceFile, null);
  assert.equal(result.PRODUCTION_E2E_SUCCESS, false);
});
