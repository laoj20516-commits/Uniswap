/**
 * R5.49 step 4: policy preview + anti-replay + signing-window + on-chain permission standing.
 * Reuses checkUsdtPolicy, prepareProxyTransfer / checkNativeTransferTx, chain.chainStatus.
 * Does not sign or broadcast.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { NILE_USDT, NILE_CHAIN_ID } from '../../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import { createChain } from '../../../sync-node-tron/scripts/chain.mjs';
import { prepareProxyTransfer } from '../../../sync-node-tron/scripts/native-proxy-transfer.mjs';
import {
  accountPermissionSnapshot,
  businessPermissionProblems,
  checkNativeTransferTx,
  snapshotFingerprint,
} from '../../../sync-node-tron/scripts/native-permission-core.mjs';
import { checkUsdtPolicy } from '../r548/core.mjs';
import { dataPaths } from '../../data-home/resolve.mjs';
import { defaultPolicy, normalizeBuildInput } from './build-usdt-tx.mjs';

const require = createRequire(new URL('../../../sync-node-tron/package.json', import.meta.url));
const { TronWeb } = require('tronweb');
const { ethers } = require('ethers');

const CODES = new Set([
  'INVALID_CONFIG',
  'POLICY_DENIED',
  'AMOUNT_DENIED',
  'POLICY_EXPIRED',
  'PERMISSIONS_CHANGED',
  'WINDOW_EXPIRED',
  'TX_CHECK_FAILED',
  'REPLAY_DENIED',
  'CHAIN_LOOKUP_FAILED',
  'BUILD_FAILED',
]);

const fail = (code, detail) => {
  throw Object.assign(new Error(detail ? `${code}:${detail}` : code), { code });
};

const DEFAULT_WINDOW_MS = 120_000;
const TX_ID_RE = /^[a-f0-9]{64}$/i;

export function defaultSeenLedgerPath({ env = process.env } = {}) {
  return path.join(dataPaths({ env }).v25Ledger, 'r549-tx-seen.json');
}

/** Read local anti-replay ledger: { [txID]: { status, at, owner?, amount? } }. */
export function readSeenLedger(filePath, { readFileSync = fs.readFileSync, existsSync = fs.existsSync } = {}) {
  if (!filePath || !existsSync(filePath)) return {};
  try {
    const raw = JSON.parse(readFileSync(filePath, 'utf8'));
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

/**
 * Record a txID locally. status: previewed | broadcasted.
 * Does not overwrite an existing broadcasted entry with previewed.
 */
export function recordSeenTxId(filePath, txID, entry, {
  readFileSync = fs.readFileSync,
  writeFileSync = fs.writeFileSync,
  existsSync = fs.existsSync,
  mkdirSync = fs.mkdirSync,
} = {}) {
  if (!TX_ID_RE.test(txID)) fail('INVALID_CONFIG', 'txID');
  const dir = path.dirname(filePath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const ledger = readSeenLedger(filePath, { readFileSync, existsSync });
  const prev = ledger[txID.toLowerCase()];
  if (prev?.status === 'broadcasted' && entry.status !== 'broadcasted') {
    return { ledger, skipped: true, reason: 'already_broadcasted' };
  }
  ledger[txID.toLowerCase()] = {
    status: entry.status,
    at: entry.at || new Date().toISOString(),
    owner: entry.owner || null,
    amount: entry.amount || null,
    recipient: entry.recipient || null,
  };
  writeFileSync(filePath, `${JSON.stringify(ledger, null, 2)}\n`, 'utf8');
  return { ledger, skipped: false };
}

export function loadUnsignedPayload(source) {
  if (!source) return null;
  let doc = source;
  if (typeof source === 'string') {
    const text = fs.readFileSync(source, 'utf8');
    doc = JSON.parse(text);
  }
  if (!doc || typeof doc !== 'object') fail('INVALID_CONFIG', 'unsigned payload');
  const tx = doc.preparedTx || doc.tx || doc.unsignedFullTx || null;
  const expected = doc.expected || null;
  const txID = doc.unsignedTx?.txID || doc.txID || tx?.txID || null;
  return { doc, tx, expected, txID };
}

function mapPolicyError(e) {
  const msg = String(e?.message || e);
  if (msg.includes('AMOUNT')) fail('AMOUNT_DENIED');
  if (msg.includes('EXPIRED')) fail('POLICY_EXPIRED');
  fail('POLICY_DENIED');
}

/**
 * @param {object} input
 * @param {object} [deps]
 */
export async function previewUsdtPreflight(input = {}, deps = {}) {
  const evidence = {
    schemaVersion: 1,
    phase: 'R5.49_STEP_4',
    startedAt: new Date().toISOString(),
    network: 'nile',
    chainId: NILE_CHAIN_ID,
    binding: null,
    policy: null,
    policyPreview: null,
    permissions: null,
    unsignedTx: null,
    expected: null,
    chainStatus: null,
    localSeen: null,
    checks: {},
    readyForSign: false,
    ok: false,
    errors: [],
    signed: false,
    broadcastEnabled: false,
    broadcastAttempted: false,
    PRODUCTION_E2E_SUCCESS: false,
    note: 'Policy preview + standing + window + anti-replay only; not signed; not broadcast; not PRODUCTION_E2E_SUCCESS',
  };

  const windowMs = Number(input.windowMs ?? DEFAULT_WINDOW_MS);
  const nowMs = Number.isFinite(input.nowMs) ? input.nowMs : Date.now();
  const seenPath = input.seenLedgerPath ?? deps.seenLedgerPath ?? defaultSeenLedgerPath();
  const ledgerIo = deps.ledgerIo || {};

  try {
    const cfg = normalizeBuildInput({
      owner: input.owner,
      signer: input.signer,
      recipient: input.recipient,
      amount: input.amount,
      feeLimitSun: input.feeLimitSun,
      permissionId: input.permissionId ?? 3,
      fullHost: input.fullHost,
      policy: input.policy || null,
    });
    evidence.binding = {
      owner: cfg.ownerBase58,
      signerS: cfg.signerBase58,
      recipient: cfg.recipientBase58,
      contract: cfg.tokenBase58,
      contractHex41: cfg.tokenHex41,
      amount: cfg.amount,
      feeLimitSun: cfg.feeLimitSun,
      permissionId: cfg.permissionId,
      node: cfg.fullHost,
    };
    evidence.policy = {
      contract: cfg.policy.contract,
      recipients: cfg.policy.recipients,
      maxBaseUnits: cfg.policy.maxBaseUnits,
      expiresAt: cfg.policy.expiresAt,
    };

    // --- 1) Policy preview (same gate as POST /api/r548/policy/preview) ---
    try {
      checkUsdtPolicy({
        contract: cfg.policy.contract,
        recipient: cfg.recipientBase58,
        amount: cfg.amount,
        permissionId: cfg.permissionId,
      }, cfg.policy);
      evidence.policyPreview = { ok: true, permissionId: 3, note: 'Policy preview only — no broadcast' };
      evidence.checks.policyPreviewOk = true;
    } catch (e) {
      evidence.policyPreview = { ok: false };
      mapPolicyError(e);
    }

    const createChainImpl = deps.createChainImpl || createChain;
    const chain = deps.chain || createChainImpl({
      host: cfg.fullHost,
      expectedChainId: NILE_CHAIN_ID,
    });

    // --- 2) On-chain permission standing (Active #3 / Signer S) ---
    let account;
    try {
      if (deps.assertChain !== false) {
        const chainId = await chain.assertChain();
        evidence.checks.nileChainId = chainId === NILE_CHAIN_ID;
        if (!evidence.checks.nileChainId) fail('INVALID_CONFIG', 'wrong chain');
      } else {
        evidence.checks.nileChainId = true;
      }
      account = deps.account || await chain.getAccount(cfg.ownerHex41);
    } catch (e) {
      if (CODES.has(e?.code)) throw e;
      fail('CHAIN_LOOKUP_FAILED', String(e?.message || e).slice(0, 160));
    }
    const permProblems = businessPermissionProblems(account, cfg.ownerHex41, {
      permissionId: cfg.permissionId,
      signerHex41: cfg.signerHex41,
    });
    const snapshot = accountPermissionSnapshot(account, cfg.ownerHex41);
    evidence.permissions = {
      fingerprint: snapshotFingerprint(snapshot),
      active3Id: snapshot.actives.find((p) => p.id === 3)?.id ?? null,
      problems: permProblems,
    };
    evidence.checks.permissionsStanding = permProblems.length === 0;
    if (!evidence.checks.permissionsStanding) fail('PERMISSIONS_CHANGED', permProblems.join('; ').slice(0, 160));

    // --- 3) Obtain unsigned tx (provided payload preferred; else rebuild) ---
    let tx = input.tx || null;
    let expected = input.expected || null;
    let source = tx ? 'provided' : 'rebuild';
    if (!tx && input.unsignedPath) {
      const loaded = loadUnsignedPayload(input.unsignedPath);
      if (loaded.tx) {
        tx = loaded.tx;
        expected = expected || loaded.expected;
        source = 'file';
      } else if (loaded.txID && !input.rebuildIfMissing) {
        // Summary-only evidence: anti-replay can still run; window needs full body → rebuild.
        source = 'file-summary+rebuild';
      }
    }
    if (!tx) {
      const prepare = deps.prepare || prepareProxyTransfer;
      try {
        const prepared = await prepare({
          chain,
          ethers,
          expectedChainId: NILE_CHAIN_ID,
          ownerHex41: cfg.ownerHex41,
          signerHex41: cfg.signerHex41,
          tokenHex41: cfg.tokenHex41,
          toHex41: cfg.recipientHex41,
          amount: BigInt(cfg.amount),
          feeLimit: cfg.feeLimitSun,
          windowMs,
        });
        tx = prepared.tx;
        expected = prepared.expected;
        if (!source.startsWith('file')) source = 'rebuild';
      } catch (e) {
        fail('BUILD_FAILED', String(e?.message || e).slice(0, 200));
      }
    }
    if (!expected) {
      expected = {
        ownerHex41: cfg.ownerHex41,
        signerHex41: cfg.signerHex41,
        tokenHex41: cfg.tokenHex41,
        toHex41: cfg.recipientHex41,
        amount: cfg.amount,
        permissionId: cfg.permissionId,
        feeLimit: cfg.feeLimitSun,
        txID: tx.txID,
      };
    }
    evidence.checks.txSource = source;
    evidence.unsignedTx = {
      txID: tx.txID,
      Permission_id: tx.raw_data?.contract?.[0]?.Permission_id,
      type: tx.raw_data?.contract?.[0]?.type,
      expiration: tx.raw_data?.expiration ?? null,
      timestamp: tx.raw_data?.timestamp ?? null,
      fee_limit: tx.raw_data?.fee_limit,
      remainingMs: Number.isFinite(tx.raw_data?.expiration)
        ? Math.max(0, Number(tx.raw_data.expiration) - nowMs)
        : null,
    };
    evidence.expected = {
      ownerHex41: expected.ownerHex41,
      signerHex41: expected.signerHex41,
      toHex41: expected.toHex41,
      tokenHex41: expected.tokenHex41,
      amount: String(expected.amount),
      permissionId: Number(expected.permissionId),
      feeLimit: expected.feeLimit,
      txID: expected.txID || tx.txID,
    };
    evidence.preparedTx = tx;

    // --- 4) Signing window / structural check ---
    const windowProblems = checkNativeTransferTx(ethers, tx, {
      ...expected,
      amount: expected.amount,
      nowMs,
      windowMs,
    });
    evidence.checks.signingWindowOk = windowProblems.length === 0;
    evidence.checks.stillUnsigned = !tx.signature || (Array.isArray(tx.signature) && tx.signature.length === 0);
    evidence.checks.permissionIdIs3 = Number(tx.raw_data?.contract?.[0]?.Permission_id) === 3;
    evidence.checks.tokenIsNileUsdt = String(expected.tokenHex41).toLowerCase() === NILE_USDT;
    if (!evidence.checks.signingWindowOk) {
      const expired = windowProblems.some((p) => /expir|window|unsigned/i.test(p));
      fail(expired ? 'WINDOW_EXPIRED' : 'TX_CHECK_FAILED', windowProblems.join('; ').slice(0, 200));
    }

    // --- 5) Chain anti-replay ---
    const txID = String(tx.txID).toLowerCase();
    if (!TX_ID_RE.test(txID)) fail('TX_CHECK_FAILED', 'txID');
    let status;
    try {
      status = deps.chainStatus
        ? await deps.chainStatus(txID)
        : await chain.chainStatus(txID);
    } catch (e) {
      fail('CHAIN_LOOKUP_FAILED', String(e?.message || e).slice(0, 160));
    }
    evidence.chainStatus = status;
    evidence.checks.notOnChain = status?.status === 'NOT_FOUND';
    if (status?.status === 'SUCCESS' || status?.status === 'FAILED' || status?.status === 'PENDING') {
      fail('REPLAY_DENIED', `chainStatus=${status.status}`);
    }
    if (!evidence.checks.notOnChain) fail('REPLAY_DENIED', `chainStatus=${status?.status}`);

    // --- 6) Local anti-replay ledger ---
    const ledger = readSeenLedger(seenPath, ledgerIo);
    const prior = ledger[txID];
    evidence.localSeen = {
      path: seenPath,
      priorStatus: prior?.status ?? null,
    };
    evidence.checks.localNotBroadcasted = prior?.status !== 'broadcasted';
    if (!evidence.checks.localNotBroadcasted) fail('REPLAY_DENIED', 'local ledger broadcasted');

    if (deps.recordPreview !== false) {
      recordSeenTxId(seenPath, txID, {
        status: 'previewed',
        at: new Date().toISOString(),
        owner: cfg.ownerBase58,
        amount: cfg.amount,
        recipient: cfg.recipientBase58,
      }, ledgerIo);
      evidence.localSeen.recorded = 'previewed';
    }

    evidence.checks.readyForSign = true;
    evidence.readyForSign = true;
    // Drop non-boolean helper from ok aggregation
    const { txSource: _src, ...boolChecks } = evidence.checks;
    evidence.ok = Object.values(boolChecks).every(Boolean);
  } catch (error) {
    evidence.errors.push({
      code: CODES.has(error?.code) ? error.code : 'BUILD_FAILED',
      detail: String(error?.message || error).slice(0, 240),
    });
    evidence.ok = false;
    evidence.readyForSign = false;
  }
  evidence.completedAt = new Date().toISOString();
  return evidence;
}

export { defaultPolicy, normalizeBuildInput };
