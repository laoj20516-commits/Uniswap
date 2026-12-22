/**
 * R5.49 step 6: wait for Nile receipt + verify Transfer event.
 * Only this step may set PRODUCTION_E2E_SUCCESS=true when SUCCESS + Transfer match.
 */
import { createRequire } from 'node:module';
import { NILE_CHAIN_ID, NILE_USDT } from '../../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import { createChain } from '../../../sync-node-tron/scripts/chain.mjs';
import {
  transferEventsOf,
  verifyNativeTransferTransaction,
} from '../../../sync-node-tron/scripts/native-permission-core.mjs';
import { NILE_ORIGIN } from '../../../sync-node-nile-orchestrator/src/constants.mjs';
import { defaultR549EvidenceDir, writeR549Evidence } from './evidence.mjs';

const require = createRequire(new URL('../../../sync-node-tron/package.json', import.meta.url));
const { ethers } = require('ethers');

const CODES = new Set([
  'INVALID_CONFIG',
  'TXID_REQUIRED',
  'TIMEOUT',
  'RECEIPT_FAILED',
  'TRANSFER_MISMATCH',
  'CHAIN_LOOKUP_FAILED',
  'EVIDENCE_WRITE_FAILED',
]);

const fail = (code, detail) => {
  throw Object.assign(new Error(detail ? `${code}:${detail}` : code), { code });
};

const TX_ID_RE = /^[a-f0-9]{64}$/i;

const sleep = (ms, impl) => (impl || ((n) => new Promise((r) => setTimeout(r, n))))(ms);

/**
 * Poll until SUCCESS/FAILED or timeout.
 * @param {object} input
 * @param {object} [deps]
 */
export async function confirmUsdtReceipt(input = {}, deps = {}) {
  const evidence = {
    schemaVersion: 1,
    phase: 'R5.49_STEP_6',
    startedAt: new Date().toISOString(),
    network: 'nile',
    chainId: NILE_CHAIN_ID,
    txID: null,
    expected: null,
    chainStatus: null,
    receipt: null,
    transferEvents: null,
    evidenceFile: null,
    checks: {},
    ok: false,
    errors: [],
    signed: true,
    broadcastAttempted: true,
    PRODUCTION_E2E_SUCCESS: false,
    note: 'PRODUCTION_E2E_SUCCESS only when SUCCESS receipt + matching Transfer + evidence on disk',
  };

  const pollMs = Number(input.pollMs ?? 2_000);
  const timeoutMs = Number(input.timeoutMs ?? 120_000);
  const fullHost = String(input.fullHost || process.env.NILE_FULL_HOST || process.env.NILE_URL || NILE_ORIGIN).replace(/\/$/, '');
  const sleepImpl = deps.sleep;

  try {
    const txID = String(input.txID || input.signedTx?.txID || '').toLowerCase();
    if (!TX_ID_RE.test(txID)) fail('TXID_REQUIRED');
    evidence.txID = txID;

    const expected = input.expected || null;
    if (!expected?.ownerHex41 || !expected?.toHex41 || !expected?.tokenHex41 || expected.amount == null) {
      fail('INVALID_CONFIG', 'expected binding');
    }
    evidence.expected = {
      ownerHex41: expected.ownerHex41,
      signerHex41: expected.signerHex41 || null,
      toHex41: expected.toHex41,
      tokenHex41: expected.tokenHex41,
      amount: String(expected.amount),
      permissionId: Number(expected.permissionId ?? 3),
      feeLimit: expected.feeLimit,
      txID: expected.txID || txID,
    };
    evidence.checks.tokenIsNileUsdt = String(evidence.expected.tokenHex41).toLowerCase() === NILE_USDT;

    const createChainImpl = deps.createChainImpl || createChain;
    const chain = deps.chain || createChainImpl({ host: fullHost, expectedChainId: NILE_CHAIN_ID });
    if (deps.assertChain !== false && typeof chain.assertChain === 'function') {
      const id = await chain.assertChain();
      evidence.checks.nileChainId = id === NILE_CHAIN_ID;
      if (!evidence.checks.nileChainId) fail('INVALID_CONFIG', 'wrong chain');
    } else {
      evidence.checks.nileChainId = true;
    }

    const deadline = Date.now() + timeoutMs;
    let status = null;
    while (Date.now() <= deadline) {
      status = deps.chainStatus
        ? await deps.chainStatus(txID)
        : await chain.chainStatus(txID);
      evidence.chainStatus = status;
      if (status?.status === 'SUCCESS' || status?.status === 'FAILED') break;
      if (Date.now() + pollMs > deadline) break;
      await sleep(pollMs, sleepImpl);
    }

    evidence.checks.confirmed = status?.status === 'SUCCESS';
    if (status?.status === 'FAILED') fail('RECEIPT_FAILED', status.receiptResult || status.resMessage || 'FAILED');
    if (status?.status !== 'SUCCESS') fail('TIMEOUT', status?.status || 'PENDING');

    let tx;
    let info;
    try {
      const http = deps.http || ((endpoint, body) => chain.http(endpoint, body));
      tx = deps.tx || await http('wallet/gettransactionbyid', { value: txID });
      info = deps.info || await http('wallet/gettransactioninfobyid', { value: txID });
    } catch (e) {
      fail('CHAIN_LOOKUP_FAILED', String(e?.message || e).slice(0, 160));
    }

    evidence.receipt = {
      blockNumber: info?.blockNumber ?? status?.blockNumber ?? null,
      receiptResult: info?.receipt?.result ?? status?.receiptResult ?? null,
      feeSun: info?.fee ?? status?.feeSun ?? null,
      energy: info?.receipt?.energy_usage_total ?? status?.energy ?? null,
      contractRet: tx?.ret?.[0]?.contractRet ?? null,
    };

    const mismatch = verifyNativeTransferTransaction(ethers, tx, info, {
      ...evidence.expected,
      txID,
    });
    evidence.checks.transferVerified = mismatch === null;
    if (mismatch) fail('TRANSFER_MISMATCH', String(mismatch).slice(0, 200));

    const events = transferEventsOf(info, evidence.expected.tokenHex41);
    evidence.transferEvents = events.map((e) => ({
      fromHex41: e.fromHex41,
      toHex41: e.toHex41,
      amount: e.amount.toString(),
    }));
    evidence.checks.transferCount = evidence.transferEvents.length >= 1;

    const chainOk = evidence.checks.confirmed
      && evidence.checks.transferVerified
      && evidence.checks.nileChainId
      && evidence.checks.tokenIsNileUsdt;
    // txID / SUCCESS alone is not enough — evidence must land on disk outside the repo.
    if (chainOk) {
      try {
        const write = deps.writeEvidence || ((args) => writeR549Evidence(args));
        const written = write({
          evidenceDir: input.evidenceDir || deps.evidenceDir || defaultR549EvidenceDir({ env: deps.env }),
          fileName: input.evidenceFileName || `r549-step6-${txID.slice(0, 16)}-${Date.now()}.json`,
          pack: {
            phase: 'R5.49_STEP_6',
            txID,
            expected: evidence.expected,
            chainStatus: evidence.chainStatus,
            receipt: evidence.receipt,
            transferEvents: evidence.transferEvents,
            checks: { ...evidence.checks, evidenceOnDisk: true },
            // Disk write is the last gate; file content claims success only if this write returns.
            PRODUCTION_E2E_SUCCESS: true,
          },
          env: deps.env,
        });
        evidence.evidenceFile = written.file;
        evidence.checks.evidenceOnDisk = true;
      } catch (e) {
        evidence.checks.evidenceOnDisk = false;
        fail('EVIDENCE_WRITE_FAILED', String(e?.message || e).slice(0, 160));
      }
    } else {
      evidence.checks.evidenceOnDisk = false;
    }

    evidence.PRODUCTION_E2E_SUCCESS = chainOk && evidence.checks.evidenceOnDisk === true;
    evidence.checks.productionE2eSuccess = evidence.PRODUCTION_E2E_SUCCESS;
    evidence.ok = evidence.PRODUCTION_E2E_SUCCESS;
  } catch (error) {
    evidence.errors.push({
      code: CODES.has(error?.code) ? error.code : 'RECEIPT_FAILED',
      detail: String(error?.message || error).slice(0, 240),
    });
    evidence.ok = false;
    evidence.PRODUCTION_E2E_SUCCESS = false;
  }
  evidence.completedAt = new Date().toISOString();
  return evidence;
}
