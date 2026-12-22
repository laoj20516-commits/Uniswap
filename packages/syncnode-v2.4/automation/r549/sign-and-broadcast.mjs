/**
 * R5.49 step 5: controlled Signer S sign + single broadcastOnce.
 * Re-runs step-4 preflight; requires V25_ALLOW_BROADCAST + operator confirm.
 * Does not set PRODUCTION_E2E_SUCCESS (step 6 receipt / Transfer).
 */
import { createRequire } from 'node:module';
import { NILE_CHAIN_ID } from '../../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import { createChain } from '../../../sync-node-tron/scripts/chain.mjs';
import {
  accountPermissionSnapshot,
  checkNativeTransferTx,
  tallyAgainstPermission,
} from '../../../sync-node-tron/scripts/native-permission-core.mjs';
import {
  previewUsdtPreflight,
  recordSeenTxId,
  defaultSeenLedgerPath,
} from './preview-policy.mjs';
import {
  loadIndependentSigner,
  resolveSignerMaterial,
  recoverSignerHex41FromDigest,
  toHex41,
  toBase58,
} from './probe-signer.mjs';

const require = createRequire(new URL('../../../sync-node-tron/package.json', import.meta.url));
const { ethers } = require('ethers');

/** Exact operator confirm token (not a loose boolean). */
export const APPROVE_TOKEN = 'I_CONFIRM_NILE_USDT_BROADCAST';

const CODES = new Set([
  'INVALID_CONFIG',
  'BROADCAST_DISABLED',
  'OPERATOR_CONFIRM_REQUIRED',
  'CONFIRM_MISMATCH',
  'PREFLIGHT_FAILED',
  'SIGNER_LOAD_FAILED',
  'SIGN_FAILED',
  'RECOVER_MISMATCH',
  'WEIGHT_FAILED',
  'BROADCAST_REJECTED',
  'BROADCAST_UNKNOWN',
]);

const fail = (code, detail) => {
  throw Object.assign(new Error(detail ? `${code}:${detail}` : code), { code });
};

export function assertBroadcastGates({
  env = process.env,
  broadcastEnabled = null,
  approveBroadcast = null,
} = {}) {
  const armed = broadcastEnabled === true || env.V25_ALLOW_BROADCAST === 'true';
  if (!armed) fail('BROADCAST_DISABLED');
  const token = approveBroadcast === true
    ? APPROVE_TOKEN
    : (typeof approveBroadcast === 'string' ? approveBroadcast : env.R549_APPROVE_BROADCAST);
  if (token !== APPROVE_TOKEN) fail('OPERATOR_CONFIRM_REQUIRED');
  return { broadcastEnabled: true, approveToken: APPROVE_TOKEN };
}

export function assertOperatorBindingConfirm({
  recipient,
  amount,
  confirmRecipient = process.env.R549_CONFIRM_RECIPIENT,
  confirmAmount = process.env.R549_CONFIRM_AMOUNT,
} = {}) {
  if (!confirmRecipient || !confirmAmount) fail('OPERATOR_CONFIRM_REQUIRED', 'confirm recipient+amount');
  if (toBase58(confirmRecipient) !== toBase58(recipient)) fail('CONFIRM_MISMATCH', 'recipient');
  if (String(confirmAmount) !== String(amount)) fail('CONFIRM_MISMATCH', 'amount');
  return true;
}

/**
 * @param {object} input
 * @param {object} [deps]
 */
export async function signAndBroadcastUsdt(input = {}, deps = {}) {
  const evidence = {
    schemaVersion: 1,
    phase: 'R5.49_STEP_5',
    startedAt: new Date().toISOString(),
    network: 'nile',
    chainId: NILE_CHAIN_ID,
    binding: null,
    preflight: null,
    signedTx: null,
    broadcast: null,
    checks: {},
    ok: false,
    errors: [],
    signed: false,
    broadcastEnabled: false,
    broadcastAttempted: false,
    broadcastAccepted: false,
    PRODUCTION_E2E_SUCCESS: false,
    note: 'Controlled sign+broadcast only; PRODUCTION_E2E_SUCCESS requires step 6 receipt + Transfer',
  };

  const env = deps.env || process.env;
  const seenPath = input.seenLedgerPath ?? deps.seenLedgerPath ?? defaultSeenLedgerPath({ env });
  const ledgerIo = deps.ledgerIo || {};
  const skipSignWeight = deps.skipSignWeight === true;

  try {
    const gates = assertBroadcastGates({
      env,
      broadcastEnabled: input.broadcastEnabled,
      approveBroadcast: input.approveBroadcast,
    });
    evidence.broadcastEnabled = gates.broadcastEnabled;
    evidence.checks.broadcastGateArmed = true;
    evidence.checks.operatorConfirmed = true;

    assertOperatorBindingConfirm({
      recipient: input.recipient || input.signer || env.R549_USDT_RECIPIENT || env.SYNCNODE_SIGNER_BASE58,
      amount: input.amount || env.R549_USDT_AMOUNT || '1',
      confirmRecipient: input.confirmRecipient ?? env.R549_CONFIRM_RECIPIENT,
      confirmAmount: input.confirmAmount ?? env.R549_CONFIRM_AMOUNT,
    });
    evidence.checks.bindingConfirmed = true;

    // --- Re-run step 4 preflight (fresh window / permissions / anti-replay) ---
    const preview = deps.preview || previewUsdtPreflight;
    const preflight = await preview({
      owner: input.owner,
      signer: input.signer,
      recipient: input.recipient,
      amount: input.amount,
      feeLimitSun: input.feeLimitSun,
      fullHost: input.fullHost,
      policy: input.policy,
      windowMs: input.windowMs,
      seenLedgerPath: seenPath,
      rebuildIfMissing: true,
      ...(input.tx ? { tx: input.tx, expected: input.expected } : {}),
    }, {
      chain: deps.chain,
      createChainImpl: deps.createChainImpl,
      prepare: deps.prepare,
      account: deps.account,
      assertChain: deps.assertChain,
      chainStatus: deps.chainStatus,
      ledgerIo,
      recordPreview: deps.recordPreview,
    });
    evidence.preflight = {
      ok: preflight.ok,
      readyForSign: preflight.readyForSign,
      txID: preflight.unsignedTx?.txID || null,
      errors: preflight.errors,
      chainStatus: preflight.chainStatus,
      permissionsFingerprint: preflight.permissions?.fingerprint || null,
    };
    evidence.binding = preflight.binding;
    evidence.checks.preflightOk = preflight.ok === true && preflight.readyForSign === true;
    if (!evidence.checks.preflightOk) fail('PREFLIGHT_FAILED', preflight.errors?.[0]?.code || 'not ready');

    const unsigned = preflight.preparedTx;
    const expected = preflight.expected;
    if (!unsigned?.txID || !expected) fail('PREFLIGHT_FAILED', 'missing preparedTx');

    // Window still open at sign time
    const nowMs = Number.isFinite(input.nowMs) ? input.nowMs : Date.now();
    const windowMs = Number(input.windowMs ?? 120_000);
    const windowProblems = checkNativeTransferTx(ethers, unsigned, { ...expected, nowMs, windowMs });
    evidence.checks.signingWindowOk = windowProblems.length === 0;
    if (!evidence.checks.signingWindowOk) fail('PREFLIGHT_FAILED', windowProblems.join('; ').slice(0, 160));

    // --- Load Independent Signer S ---
    const loadSigner = deps.loadSigner || loadIndependentSigner;
    let material;
    let independent;
    try {
      material = deps.material || resolveSignerMaterial({ expectedSignerBase58: input.signer || env.SYNCNODE_SIGNER_BASE58 });
      independent = loadSigner(material);
    } catch (e) {
      fail(CODES.has(e?.code) ? e.code : 'SIGNER_LOAD_FAILED', String(e?.message || e).slice(0, 120));
    }
    evidence.checks.signerAddressMatch = toHex41(independent.address) === material.expectedHex41;
    if (!evidence.checks.signerAddressMatch) fail('RECOVER_MISMATCH', 'signer address');
    evidence.signEngine = independent.engine || null;

    let digestSig;
    try {
      digestSig = await independent.signDigest(unsigned.txID);
    } catch (e) {
      fail('SIGN_FAILED', String(e?.message || e).slice(0, 120));
    }
    const recovered = recoverSignerHex41FromDigest(unsigned.txID, digestSig);
    evidence.checks.digestRecoversToSignerS = recovered === material.expectedHex41;
    if (!evidence.checks.digestRecoversToSignerS) fail('RECOVER_MISMATCH');

    const signed = { ...structuredClone(unsigned), signature: [digestSig] };
    evidence.signed = true;
    evidence.signedTx = {
      txID: signed.txID,
      Permission_id: signed.raw_data?.contract?.[0]?.Permission_id,
      signatureCount: signed.signature?.length ?? 0,
    };
    evidence.checks.signedKeepsPermissionId3 = Number(signed.raw_data?.contract?.[0]?.Permission_id) === 3;
    evidence.checks.signedTxIdUnchanged = signed.txID === unsigned.txID;
    if (!evidence.checks.signedKeepsPermissionId3 || !evidence.checks.signedTxIdUnchanged) fail('SIGN_FAILED');

    // Local permission tally (no broadcast yet)
    const createChainImpl = deps.createChainImpl || createChain;
    const chain = deps.chain || createChainImpl({
      host: preflight.binding.node,
      expectedChainId: NILE_CHAIN_ID,
    });
    const account = deps.account || await chain.getAccount(expected.ownerHex41);
    const permission = accountPermissionSnapshot(account, expected.ownerHex41)
      .actives.find((p) => p.id === expected.permissionId);
    const tally = tallyAgainstPermission(ethers, signed, permission);
    evidence.checks.tallyEnough = tally.enough === true
      && tally.signers.length === 1
      && tally.signers[0] === expected.signerHex41;
    if (!evidence.checks.tallyEnough) fail('WEIGHT_FAILED', tally.problems.join('; ').slice(0, 120));

    if (!skipSignWeight && typeof chain.signWeight === 'function') {
      try {
        const sw = await chain.signWeight(signed);
        const code = sw?.result && typeof sw.result === 'object'
          ? (sw.result.code ?? 'ENOUGH_PERMISSION')
          : null;
        evidence.checks.signWeightEnough = code === 'ENOUGH_PERMISSION'
          || (sw?.result && typeof sw.result === 'object' && sw.result.code === undefined && Number(sw.current_weight) >= Number(sw.permission?.threshold));
        if (!evidence.checks.signWeightEnough) fail('WEIGHT_FAILED', `signWeight ${code}`);
      } catch (e) {
        fail('WEIGHT_FAILED', String(e?.message || e).slice(0, 120));
      }
    } else {
      evidence.checks.signWeightEnough = true;
      evidence.signWeightSkipped = true;
    }

    // --- Broadcast once ---
    evidence.broadcastAttempted = true;
    const broadcastOnce = deps.broadcastOnce || ((tx) => chain.broadcastOnce(tx));
    let broadcastResult;
    try {
      broadcastResult = await broadcastOnce(signed);
    } catch (e) {
      evidence.broadcast = { result: null, error: String(e?.message || e).slice(0, 160) };
      fail('BROADCAST_UNKNOWN', evidence.broadcast.error);
    }
    evidence.broadcast = {
      result: broadcastResult?.result ?? null,
      code: broadcastResult?.code ?? null,
      message: broadcastResult?.message ?? null,
      error: broadcastResult?.error ?? null,
    };
    if (broadcastResult?.result === true) {
      evidence.broadcastAccepted = true;
      evidence.checks.broadcastAccepted = true;
      recordSeenTxId(seenPath, signed.txID, {
        status: 'broadcasted',
        at: new Date().toISOString(),
        owner: evidence.binding?.owner,
        amount: evidence.binding?.amount,
        recipient: evidence.binding?.recipient,
      }, ledgerIo);
      evidence.localSeen = { path: seenPath, recorded: 'broadcasted' };
    } else if (broadcastResult?.result === false) {
      evidence.checks.broadcastAccepted = false;
      fail('BROADCAST_REJECTED', broadcastResult.code || broadcastResult.message || 'refused');
    } else {
      evidence.checks.broadcastAccepted = false;
      // Node may still hold the tx — surface unknown; step 6 can resolve by txID.
      fail('BROADCAST_UNKNOWN', broadcastResult?.error || 'indeterminate');
    }

    evidence.preparedSignedTx = signed;
    evidence.expected = expected;
    evidence.ok = Object.entries(evidence.checks)
      .filter(([k]) => k !== 'txSource')
      .every(([, v]) => v === true);
  } catch (error) {
    evidence.errors.push({
      code: CODES.has(error?.code) ? error.code : 'BROADCAST_UNKNOWN',
      detail: String(error?.message || error).slice(0, 240),
    });
    evidence.ok = false;
  }
  evidence.completedAt = new Date().toISOString();
  return evidence;
}
