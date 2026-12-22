import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { harness, A, B, S, KEY_A } from '../../../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';
import { ethers, TronWeb } from '../../../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
import { createV25NileLiveFactory } from '../live-chain-adapter.mjs';
import { NILE_CAIP2 } from '../../r566/walletconnect-session.mjs';
import { NILE_USDT } from '../../../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import { LIVE_APPROVE_TOKEN } from '../../r563/live-gates.mjs';
import { createLiveChainApi } from '../../r563/live-chain.mjs';
import { createSignerAdapter, ROLES } from '../signer-adapter.mjs';
import { waitForReceipt } from '../receipt-verifier.mjs';
import { createRecoveryManager, openNileRecovery } from '../recovery-manager.mjs';
import { assertEvidenceComplete, writeLiveEvidencePack } from '../evidence-store.mjs';
import { runNileLiveProductionE2e } from '../production-e2e.mjs';

const OWNER = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const SIGNER = 'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi';
const plan = {
  network: 'nile',
  mode: 'SERVER_MANAGED_MODE',
  owner: OWNER,
  spender: SIGNER,
  recipient: OWNER,
  token: NILE_USDT,
  amount: '1',
};

test('should refuse Owner/Signer role swap', async () => {
  const adapter = createSignerAdapter({
    ownerSigner: { address: SIGNER, signTransaction: async (tx) => tx },
    spenderSigner: { address: OWNER, signTransaction: async (tx) => tx },
  });
  await assert.rejects(
    () => adapter.signApprove({ txID: 'aa'.repeat(32) }, plan),
    (e) => e.code === 'SIGNER_ROLE_MISMATCH',
  );
});

test('should treat timeout as RECEIPT_PENDING not success', async () => {
  await assert.rejects(
    () => waitForReceipt({
      txID: 'ab'.repeat(32),
      chainStatus: async () => ({ status: 'PENDING' }),
      timeoutMs: 20,
      pollMs: 5,
      now: (() => { let t = 0; return () => (t += 10); })(),
      sleep: async () => {},
    }),
    (e) => e.code === 'RECEIPT_PENDING',
  );
});

test('should skip duplicate approve broadcast after SUCCESS', () => {
  const recovery = createRecoveryManager();
  recovery.recordApprove(plan, 'aa'.repeat(32), 'SUCCESS');
  assert.equal(recovery.shouldSkipBroadcast('APPROVE', plan), 'aa'.repeat(32));
});

test('should block transferFrom after revoke', () => {
  const recovery = createRecoveryManager();
  recovery.markRevoked(plan);
  assert.throws(() => recovery.resume(plan), (e) => e.code === 'PLAN_STOPPED');
});

test('should claim PRODUCTION_E2E_SUCCESS only with receipts + zero allowance + disk evidence', async (t) => {
  let allowance = 0n;
  let n = 0;
  const txid = () => (++n).toString(16).padStart(64, '0');
  const api = createLiveChainApi({
    readAllowance: async () => allowance,
    buildApproveTx: async () => ({ txID: txid() }),
    buildTransferFromTx: async () => ({ txID: txid() }),
    signApprove: async (tx) => tx,
    signTransferFrom: async (tx) => tx,
    broadcastOnce: async () => ({ result: true }),
    waitReceipt: async ({ kind }) => {
      if (kind === 'APPROVE') allowance = 1n;
      if (kind === 'TRANSFER_FROM') allowance = 0n;
      return { status: 'SUCCESS', ok: true };
    },
  });
  const dir = temporaryDirectory(t);
  const options = {
    plan,
    api,
    broadcastEnabled: true,
    approveBroadcast: LIVE_APPROVE_TOKEN,
    confirmOwner: OWNER,
    confirmSpender: SIGNER,
    confirmRecipient: OWNER,
    confirmAmount: '1',
    writeEvidence: ({ fileName, pack }) => {
      const file = path.join(dir, fileName);
      fs.writeFileSync(file, JSON.stringify(pack));
      return { file, fileName };
    },
    recovery: createRecoveryManager(),
  };
  const out = await runNileLiveProductionE2e(options);
  assert.equal(out.PRODUCTION_E2E_SUCCESS, true);
  assert.equal(out.allowanceAfterTransfer, '0');
  assert.equal(assertEvidenceComplete(out), true);
  assert.equal((await runNileLiveProductionE2e(options)).PRODUCTION_E2E_SUCCESS, true);
  const evidence = JSON.parse(fs.readFileSync(out.evidenceFile, 'utf8'));
  fs.writeFileSync(out.evidenceFile, JSON.stringify(evidence) + '\n');
  assert.equal((await runNileLiveProductionE2e(options)).PRODUCTION_E2E_SUCCESS, false);
  fs.unlinkSync(out.evidenceFile);
  assert.equal((await runNileLiveProductionE2e(options)).PRODUCTION_E2E_SUCCESS, false);
  assert.equal(n, 2);
});

test('should not claim E2E when residual allowance remains', async () => {
  let allowance = 0n;
  let n = 0;
  const txid = () => (++n).toString(16).padStart(64, '0');
  const api = createLiveChainApi({
    readAllowance: async () => allowance,
    buildApproveTx: async () => ({ txID: txid() }),
    buildTransferFromTx: async () => ({ txID: txid() }),
    signApprove: async (tx) => tx,
    signTransferFrom: async (tx) => tx,
    broadcastOnce: async () => ({ result: true }),
    waitReceipt: async ({ kind }) => {
      if (kind === 'APPROVE') allowance = 1n;
      if (kind === 'TRANSFER_FROM') allowance = 1n;
      return { status: 'SUCCESS', ok: true };
    },
  });
  const out = await runNileLiveProductionE2e({
    plan,
    api,
    broadcastEnabled: true,
    approveBroadcast: LIVE_APPROVE_TOKEN,
    confirmOwner: OWNER,
    confirmSpender: SIGNER,
    confirmRecipient: OWNER,
    confirmAmount: '1',
    writeEvidence: ({ fileName }) => ({ file: `/memory/${fileName}`, fileName }),
  });
  assert.equal(out.PRODUCTION_E2E_SUCCESS, false);
  assert.equal(out.allowanceAfterTransfer, '1');
});

test('writeLiveEvidencePack never sets E2E true unless pack already verified', () => {
  const written = writeLiveEvidencePack({
    pack: { transferTxid: 'ab'.repeat(32), PRODUCTION_E2E_SUCCESS: false },
    write: ({ pack }) => ({ file: '/memory/x', pack }),
  });
  assert.equal(written.file, '/memory/x');
});

test('signer adapter labels duties', () => {
  assert.equal(ROLES.OWNER_APPROVE, 'OWNER_APPROVE');
  assert.equal(ROLES.SIGNER_TRANSFER_FROM, 'SIGNER_TRANSFER_FROM');
});

function temporaryDirectory(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r564-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('reopens the recovery ledger after each ambiguous broadcast and polls without resending', async (t) => {
  const dir = temporaryDirectory(t);
  const dbFile = path.join(dir, 'recovery.sqlite');
  const approve = 'a1'.repeat(32);
  const transfer = 'b2'.repeat(32);
  const sent = [];
  const confirmed = [];
  let allowance = 0n;
  let recovery;

  function run(writeEvidence = () => ({ file: null })) {
    return runNileLiveProductionE2e({
      plan, recovery, broadcastEnabled: true, approveBroadcast: LIVE_APPROVE_TOKEN,
      confirmOwner: OWNER, confirmSpender: SIGNER, confirmRecipient: OWNER, confirmAmount: '1',
      writeEvidence,
      api: createLiveChainApi({
        readAllowance: async () => allowance,
        buildApproveTx: async () => ({ txID: approve }),
        buildTransferFromTx: async () => ({ txID: transfer }),
        signApprove: async (tx) => tx,
        signTransferFrom: async (tx) => tx,
        broadcastOnce: async ({ txID }) => {
          sent.push(txID);
          const row = recovery.snapshot(plan);
          assert.equal(txID === approve ? row.approveTxid : row.transferTxid, txID);
          throw Object.assign(new Error('lost response'), { code: 'BROADCAST_UNKNOWN' });
        },
        waitReceipt: async ({ txID, kind }) => {
          confirmed.push([txID, kind]);
          if (kind === 'APPROVE' && !sent.includes(transfer)) allowance = 1n;
          if (kind === 'TRANSFER_FROM') allowance = 0n;
          return { status: 'SUCCESS', txID };
        },
      }),
    });
  }

  async function withRecovery(check) {
    recovery = openNileRecovery(dbFile);
    try {
      await check();
    } finally {
      recovery.close();
    }
  }

  await withRecovery(async () => {
    await assert.rejects(() => run(), { code: 'BROADCAST_UNKNOWN' });
    assert.equal(recovery.resume(plan).action, 'WAIT_APPROVE');
  });
  await withRecovery(async () => {
    await assert.rejects(() => run(), { code: 'BROADCAST_UNKNOWN' });
    assert.equal(recovery.resume(plan).action, 'WAIT_TRANSFER');
  });
  await withRecovery(async () => {
    const missing = await run(() => ({ file: null }));
    assert.equal(missing.PRODUCTION_E2E_SUCCESS, false);
    assert.equal(recovery.resume(plan).action, 'FINALIZE_EVIDENCE');
  });
  await withRecovery(async () => {
    const result = await run(({ fileName, pack }) => {
      const file = path.join(dir, fileName);
      fs.writeFileSync(file, JSON.stringify(pack));
      return { file, fileName };
    });
    assert.equal(result.PRODUCTION_E2E_SUCCESS, true);
    assert.equal(recovery.snapshot(plan).status, 'COMPLETE');
  });
  await withRecovery(async () => {
    assert.equal((await run()).PRODUCTION_E2E_SUCCESS, true);
  });
  assert.deepEqual(sent, [approve, transfer]);
  assert.deepEqual(confirmed, [
    [approve, 'APPROVE'], [approve, 'APPROVE'], [transfer, 'TRANSFER_FROM'],
    [approve, 'APPROVE'], [transfer, 'TRANSFER_FROM'],
  ]);
});

test('binds the Nile WalletConnect session and signed payload before simulated broadcast', async (t) => {
  const fixture = harness();
  t.after(() => fixture.store.close());
  let pairedAddress = TronWeb.address.fromHex(B);
  let mutate = false;
  let signingRequests = 0;
  const pair = {};
  const factory = createV25NileLiveFactory({
    services: fixture.services,
    liveNile: { chain: fixture.chain, spenderSigner: fixture.signer },
    getWcPairs: () => ({
      getSessionPair: () => pair,
      publicStatus: () => ({
        pairId: 'fixture', status: 'connected', address: pairedAddress, chainId: NILE_CAIP2,
      }),
      signTransaction: async (id, tx) => {
        assert.equal(id, 'fixture');
        signingRequests++;
        const signature = new ethers.SigningKey('0x' + KEY_A).sign('0x' + tx.txID).serialized.slice(2);
        if (mutate) tx.raw_data.fee_limit++;
        return { result: { transaction: { ...tx, signature: [signature] } } };
      },
    }),
  });
  const api = factory();
  const request = { ...plan, owner: A, spender: S, recipient: A, amount: 1n };
  await api.validate(request);
  await assert.rejects(() => api.approve(request), { code: 'SIGNER_ROLE_MISMATCH' });
  assert.equal(signingRequests, 0);

  pairedAddress = TronWeb.address.fromHex(A);
  mutate = true;
  await assert.rejects(() => api.approve(request), { code: 'SIGNED_TRANSACTION_MISMATCH' });
  assert.equal(fixture.sent.length, 0);

  mutate = false;
  await api.approve(request);
  await api.transfer(request);
  assert.equal(signingRequests, 2);
  assert.equal(fixture.signerCalls, 1);
  assert.equal(fixture.sent.length, 2);
});
