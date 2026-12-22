import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import { writeR563Evidence } from '../r563/live-evidence.mjs';
import { assertEvidenceDirSafe } from '../r549/evidence.mjs';
import { defaultAcl, ensurePrivateDir } from '../../../sync-node-tron/scripts/local-wallet-keyfile.mjs';

export function defaultR564LiveEvidenceDir({ env = process.env } = {}) {
  return path.resolve(env.R564_EVIDENCE || env.R563_EVIDENCE
    || path.join(env.USERPROFILE || env.HOME || os.homedir(), 'SyncNodeEvidence', 'R564'));
}

export function prepareLiveEvidenceDir({ evidenceDir, env } = {}) {
  const dir = assertEvidenceDirSafe(evidenceDir || defaultR564LiveEvidenceDir({ env }));
  try {
    ensurePrivateDir(dir, { acl: defaultAcl() });
    fs.accessSync(dir, fs.constants.W_OK);
  } catch (cause) {
    throw Object.assign(new Error('EVIDENCE_UNAVAILABLE', { cause }), { code: 'EVIDENCE_UNAVAILABLE' });
  }
  return dir;
}

/**
 * Persist approve/transferFrom evidence. PRODUCTION_E2E_SUCCESS only when caller already verified
 * both SUCCESS receipts AND allowance after transfer is 0.
 */
export function writeLiveEvidencePack({
  pack,
  env = process.env,
  evidenceDir,
  write = writeR563Evidence,
} = {}) {
  const transfer = String(pack?.transferTxid || pack?.transfer || 'unknown');
  const success = pack?.PRODUCTION_E2E_SUCCESS === true;
  return write({
    evidenceDir: evidenceDir || defaultR564LiveEvidenceDir({ env }),
    fileName: `r564-nile-live-${transfer.slice(0, 16)}-${Date.now()}.json`,
    pack: {
      schemaVersion: 1,
      phase: 'R5.64_NILE_LIVE',
      ...pack,
      PRODUCTION_E2E_SUCCESS: success,
    },
    env,
  });
}

export function assertEvidenceComplete(pack) {
  const approvalOk = typeof pack.approvalTxid === 'string' && /^[a-f0-9]{64}$/i.test(pack.approvalTxid);
  const transferOk = typeof pack.transferTxid === 'string' && /^[a-f0-9]{64}$/i.test(pack.transferTxid);
  const receiptsOk = pack.approveReceipt?.status === 'SUCCESS' && pack.transferReceipt?.status === 'SUCCESS'
    && pack.approveReceipt.txID === pack.approvalTxid && pack.transferReceipt.txID === pack.transferTxid
    && pack.approvalTxid !== pack.transferTxid;
  const allowanceOk = String(pack.allowanceAfterApprove) === String(pack.amount)
    && String(pack.allowanceAfterTransfer) === '0';
  const disk = typeof pack.evidenceFile === 'string' && path.isAbsolute(pack.evidenceFile);
  return approvalOk && transferOk && receiptsOk && allowanceOk && disk;
}

export function readCompleteEvidence(file, expected, expectedHash) {
  if (typeof file !== 'string' || !path.isAbsolute(file)) return null;
  try {
    if (!fs.lstatSync(file).isFile()) return null;
    const bytes = fs.readFileSync(file);
    const evidenceHash = createHash('sha256').update(bytes).digest('hex');
    if (expectedHash && evidenceHash !== expectedHash) return null;
    const evidence = { ...JSON.parse(bytes.toString('utf8')), evidenceFile: file, evidenceHash };
    const fields = ['network', 'mode', 'owner', 'spender', 'recipient', 'token', 'amount', 'approvalTxid', 'transferTxid'];
    return evidence.schemaVersion === 1 && evidence.phase === 'R5.64_NILE_LIVE'
      && evidence.PRODUCTION_E2E_SUCCESS === true && assertEvidenceComplete(evidence)
      && fields.every((field) => evidence[field] === expected[field]) ? evidence : null;
  } catch {
    return null;
  }
}
