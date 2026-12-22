/**
 * R5.64 evidence gate (ported from R5.61). Evidence-only; no signing or secret extraction.
 * Robot / navigation sources must never satisfy OFFICIAL_V3_EXPORTED or wallet stages.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../../sync-node-tron/package.json', import.meta.url));
const { TronWeb } = require('tronweb');
function sameAddress(a, b) {
  return typeof a === 'string' && typeof b === 'string' && TronWeb.isAddress(a) && TronWeb.isAddress(b)
    && TronWeb.address.toHex(a).toLowerCase() === TronWeb.address.toHex(b).toLowerCase();
}

export const stages = [
  'DEVICE_APPROVED',
  'OFFICIAL_V3_EXPORTED',
  'ENCRYPTED_HANDOFF_VERIFIED',
  'OWNER_ADDRESS_VERIFIED',
  'KEYVAULT_READY',
  'OWNER_SIGNING_VERIFIED',
  'PERMISSION_TX_CONFIRMED',
  'ACTIVE3_CHAIN_VERIFIED',
  'SIGNER_POLICY_APPROVED',
  'USDT_TX_CONFIRMED',
];

const ROBOT_SOURCES = new Set([
  'ROBOT',
  'NAVIGATION',
  'NAVIGATION_ONLY',
  'TAPS_EXECUTED_UNVERIFIED',
  'PHYSICAL_TAP',
  'OPENCV',
  'ARDUINO',
  'R562',
  'R563',
  'R564_PHYSICAL',
  'CONTROLLER_RUN',
  'VISION',
]);

const V3_ALLOWED = new Set([
  'HOLDER_CONFIRMED_OFFICIAL_EXPORT',
  'R537_PASSWORD_ONLY',
  'R537_1_OFFICIAL_EXPORT',
  'OWNER_BACKUP_V3',
]);

export function planHash(plan) {
  return createHash('sha256').update(JSON.stringify(plan)).digest('hex');
}

function isRobotSource(source) {
  if (!source || typeof source !== 'string') return false;
  const u = source.toUpperCase();
  if (ROBOT_SOURCES.has(u)) return true;
  return /ROBOT|NAVIGATION|TAP|ARDUINO|OPENCV|VISION|PHYSICAL/.test(u);
}

/**
 * Normalize real R5.37 / R5.48 / R5.49 / vault JSON into stage evidence slots.
 * Does not invent success; only maps already-verified fields.
 */
export function adaptProductionEvidence(raw = {}) {
  const evidence = { ...(raw.evidence || {}) };
  const r537 = raw.r537 || raw.v3 || raw.ownerBackup;
  if (r537?.status === 'EXPORTED' || r537?.v3ExportSuccess === true) {
    evidence.OFFICIAL_V3_EXPORTED = {
      stage: 'OFFICIAL_V3_EXPORTED',
      verified: true,
      evidenceId: r537.evidenceId || r537.id,
      verifiedAt: r537.verifiedAt || r537.completedAt,
      planHash: r537.planHash,
      source: r537.source,
      address: r537.address || r537.ownerBase58,
    };
  }
  if (r537?.handoffVerified === true || r537?.encryptedHandoff === true) {
    evidence.ENCRYPTED_HANDOFF_VERIFIED = {
      stage: 'ENCRYPTED_HANDOFF_VERIFIED',
      verified: true,
      evidenceId: r537.handoffId,
      verifiedAt: r537.verifiedAt,
      planHash: r537.planHash,
      source: r537.source || 'R537_PASSWORD_ONLY',
    };
  }
  const vault = raw.keyVault || raw.vault || raw.ownerVault;
  if (vault?.status === 'READY' || vault?.ready === true) {
    evidence.KEYVAULT_READY = {
      stage: 'KEYVAULT_READY',
      verified: true,
      evidenceId: vault.evidenceId,
      verifiedAt: vault.readyAt || vault.verifiedAt,
      planHash: vault.planHash,
      source: vault.source || 'OWNER_KEYVAULT',
    };
  }
  if (vault?.ownerSignVerified === true || vault?.signingVerified === true) {
    evidence.OWNER_SIGNING_VERIFIED = {
      stage: 'OWNER_SIGNING_VERIFIED',
      verified: true,
      evidenceId: vault.signEvidenceId,
      verifiedAt: vault.signedAt,
      planHash: vault.planHash,
      source: vault.source || 'OWNER_KEYVAULT',
    };
  }
  const r548 = raw.r548 || raw.active3;
  if (r548?.active3 === true || r548?.status === 'ACTIVE3_ALREADY' || r548?.status === 'ACTIVE3_CONFIRMED') {
    const reuse = r548.status === 'ACTIVE3_ALREADY' || r548.reuse === true;
    evidence.ACTIVE3_CHAIN_VERIFIED = {
      stage: 'ACTIVE3_CHAIN_VERIFIED',
      verified: true,
      evidenceId: r548.evidenceId || r548.txid || r548.txID,
      verifiedAt: r548.verifiedAt || r548.completedAt,
      planHash: r548.planHash,
      source: r548.source || 'R548_CHAIN_READBACK',
      txid: r548.txid || r548.txID || (reuse ? 'ACTIVE3_ALREADY' : null),
      permissionId: r548.permissionId,
      reuse,
      status: r548.status,
    };
    if (r548.txid || r548.txID) {
      evidence.PERMISSION_TX_CONFIRMED = {
        stage: 'PERMISSION_TX_CONFIRMED',
        verified: true,
        evidenceId: r548.txid || r548.txID,
        verifiedAt: r548.verifiedAt,
        planHash: r548.planHash,
        source: 'R548',
        txid: r548.txid || r548.txID,
      };
    }
  }
  const r549 = raw.r549 || raw.usdt;
  const transfer = r549?.expected && Array.isArray(r549.transferEvents)
    && r549.transferEvents.filter(e => sameAddress(e.fromHex41, r549.expected.ownerHex41)
      && sameAddress(e.toHex41, r549.expected.toHex41) && e.amount === r549.expected.amount).length === 1;
  if (r549?.policyApproved === true || (r549?.phase === 'R5.49_STEP_4' && r549?.ok === true)) {
    evidence.SIGNER_POLICY_APPROVED = {
      stage: 'SIGNER_POLICY_APPROVED',
      verified: true,
      evidenceId: r549.evidenceId,
      verifiedAt: r549.verifiedAt || r549.completedAt,
      planHash: r549.planHash,
      source: 'R549_POLICY',
    };
  }
  if (
    r549?.PRODUCTION_E2E_SUCCESS === true
    && r549?.phase === 'R5.49_STEP_6'
    && r549?.chainStatus?.status === 'SUCCESS'
    && r549?.receipt?.contractRet === 'SUCCESS' && r549?.receipt?.receiptResult === 'SUCCESS'
    && r549?.checks?.transferVerified === true && r549?.checks?.evidenceOnDisk === true && transfer
    && (r549?.txid || r549?.txID)
  ) {
    evidence.USDT_TX_CONFIRMED = {
      stage: 'USDT_TX_CONFIRMED',
      verified: true,
      evidenceId: r549.txid || r549.txID,
      verifiedAt: r549.verifiedAt || r549.completedAt || r549.writtenAt,
      planHash: r549.planHash,
      source: r549.source || 'R549_STEP_6',
      txid: r549.txid || r549.txID,
      contract: r549.contract || r549.usdtContract || r549.expected?.tokenHex41,
      amount: r549.amount ?? r549.expected?.amount,
    };
  }
  const nav = raw.navigation || raw.r564 || raw.physical;
  if (nav) {
    evidence._navigationNote = {
      status: nav.status || nav.result,
      production_e2e_success: false,
      source: 'R564_PHYSICAL',
    };
  }
  return evidence;
}

export function verifyEvidence(stage, e, plan) {
  if (!stages.includes(stage)) throw Error('UNKNOWN_STAGE');
  if (!e || e.stage !== stage || e.planHash !== planHash(plan) || e.verified !== true || !e.evidenceId || !e.verifiedAt) {
    throw Error('INVALID_EVIDENCE');
  }
  if (isRobotSource(e.source)) {
    throw Error('ROBOT_SOURCE_REJECTED');
  }
  if (stage === 'OFFICIAL_V3_EXPORTED') {
    if (!e.source) throw Error('OFFICIAL_EXPORT_REQUIRED');
    const src = String(e.source).toUpperCase();
    if (isRobotSource(e.source) || /ROBOT|NAV|TAP|VISION|ARDUINO|PHYSICAL/.test(src)) {
      throw Error('ROBOT_AS_V3_REJECTED');
    }
    if (!V3_ALLOWED.has(src)) {
      throw Error('OFFICIAL_EXPORT_REQUIRED');
    }
  }
  if (stage === 'OWNER_ADDRESS_VERIFIED' && e.address !== plan.ownerAddress) throw Error('OWNER_MISMATCH');
  if (stage === 'ACTIVE3_CHAIN_VERIFIED') {
    if (e.permissionId !== 3) throw Error('CHAIN_PROOF_REQUIRED');
    if (!e.txid && !(e.reuse === true || e.status === 'ACTIVE3_ALREADY')) throw Error('CHAIN_PROOF_REQUIRED');
  }
  if (stage === 'USDT_TX_CONFIRMED') {
    const units = value => typeof value === 'string' ? /^[0-9]+$/.test(value)
      : typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
    if (!/^[a-f0-9]{64}$/i.test(e.txid || '') || !sameAddress(e.contract, plan.usdtContract)
      || !units(e.amount) || !units(plan.maxAmount)
      || BigInt(e.amount) <= 0n || BigInt(e.amount) > BigInt(plan.maxAmount)) {
      throw Error('TRANSFER_PROOF_REQUIRED');
    }
  }
  return true;
}

export function evaluate(plan, evidence) {
  const results = [];
  for (const stage of stages) {
    try {
      verifyEvidence(stage, evidence?.[stage], plan);
      results.push({ stage, status: 'VERIFIED' });
    } catch (err) {
      results.push({ stage, status: 'BLOCKED', reason: err.message });
      break;
    }
  }
  return {
    schema: 'syncnode-r564-evidence-v1',
    validationScope: 'STRUCTURE_ONLY_NOT_CHAIN_ATTESTATION',
    planHash: planHash(plan),
    complete: results.length === stages.length && results.every((x) => x.status === 'VERIFIED'),
    production_e2e_success: false,
    results,
  };
}

export function evaluateBundle(bundle) {
  const plan = bundle.plan || {};
  const adapted = adaptProductionEvidence(bundle);
  return evaluate(plan, adapted);
}

export function main(argv = process.argv.slice(2)) {
  const file = argv[0];
  if (!file) {
    console.error('Usage: node evidence-evaluate.mjs <evidence-bundle.json>');
    process.exitCode = 2;
    return;
  }
  const abs = path.resolve(file);
  const bundle = JSON.parse(fs.readFileSync(abs, 'utf8'));
  if (bundle.navigation?.claimedStage === 'OFFICIAL_V3_EXPORTED' || bundle.r564?.claimedV3 === true) {
    const out = {
      schema: 'syncnode-r564-evidence-v1',
      complete: false,
      production_e2e_success: false,
      results: [{ stage: 'OFFICIAL_V3_EXPORTED', status: 'BLOCKED', reason: 'ROBOT_AS_V3_REJECTED' }],
    };
    console.log(JSON.stringify(out, null, 2));
    process.exitCode = 2;
    return;
  }
  const out = evaluateBundle(bundle);
  console.log(JSON.stringify(out, null, 2));
  process.exitCode = out.complete ? 0 : 1;
}

const isDirect = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isDirect) main();
