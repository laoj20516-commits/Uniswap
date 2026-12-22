/**
 * Write attributed TronLink provider connection evidence.
 * Never call from vision / robot / navigation paths.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { defaultAcl, ensurePrivateDir, pathSafetyProblems } from '../../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import { writePrivateFileExclusive } from '../../../sync-node-tron/scripts/local-wallet-setup-vault.mjs';

const require = createRequire(import.meta.url);
const { TronWeb } = require('tronweb');

const pkg = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const repoRoot = path.resolve(pkg, '../..');

export const TRONLINK_PROVIDER_CALLBACK = 'TRONLINK_PROVIDER_CALLBACK';
export const WALLETCONNECT_NILE = 'WALLETCONNECT_NILE';

/** Called only after the production TRON adapter validates the Owner transaction. */
export function writeOwnerSignatureArtifact({ task, evidenceDir = defaultR564EvidenceDir(), repoRoot: root = repoRoot } = {}) {
  if (!task?.owner || !TronWeb.isAddress(task.owner) || !/^[a-f0-9]{64}$/i.test(task.txid || '') || !task.planHash) {
    throw Object.assign(new Error('INVALID_OWNER_SIGNATURE_EVIDENCE'), { code: 'INVALID_OWNER_SIGNATURE_EVIDENCE' });
  }
  const dir = assertEvidenceDirSafe(evidenceDir, { repoRoot: root });
  ensurePrivateDir(dir, { acl: defaultAcl(), repoRoot: root });
  const pack = { schema: 'syncnode-r564-owner-signature-v1', source: 'TRON_OWNER_PERMISSION_SIGNATURE',
    address: task.owner, actionId: task.actionId, planHash: task.planHash, txID: task.txid,
    ownerSignatureVerified: true, verifiedAt: new Date().toISOString(),
    currentProviderConnectionVerified: false, broadcastPerformed: false, production_e2e_success: false };
  return writePrivateFileExclusive({ dir, fileName: `wallet-owner-signature-${randomUUID()}.json`,
    text: JSON.stringify(pack, null, 2) + '\n', acl: defaultAcl(), repoRoot: root });
}

export function defaultR564EvidenceDir({ env = process.env } = {}) {
  return path.resolve(
    env.R564_EVIDENCE || path.join(env.USERPROFILE || env.HOME || '', 'SyncNodeEvidence', 'R564'),
  );
}

export function assertEvidenceDirSafe(evidenceDir, { repoRoot: root = repoRoot } = {}) {
  const dir = path.resolve(evidenceDir);
  if (!path.isAbsolute(dir) || pathSafetyProblems(dir, { repoRoot: root }).length) {
    throw Object.assign(new Error('EVIDENCE_DIR_UNSAFE'), { code: 'EVIDENCE_DIR_UNSAFE' });
  }
  return dir;
}

/**
 * @param {{ address: string, bindingId?: string, chainId?: string, evidenceDir?: string, source?: string }} opts
 */
export function writeWalletConnectionArtifact({
  address,
  bindingId = null,
  chainId = '0xcd8690dc',
  source = TRONLINK_PROVIDER_CALLBACK,
  evidenceDir = defaultR564EvidenceDir(),
  repoRoot: root = repoRoot,
  now = () => new Date().toISOString(),
  jobId,
  jobCreatedAt,
} = {}) {
  if (typeof address !== 'string' || !TronWeb.isAddress(address) || !address.startsWith('T')) {
    throw Object.assign(new Error('INVALID_ADDRESS'), { code: 'INVALID_ADDRESS' });
  }
  const allowedSources = new Set([TRONLINK_PROVIDER_CALLBACK, WALLETCONNECT_NILE]);
  const connectionSource = allowedSources.has(source) ? source : TRONLINK_PROVIDER_CALLBACK;
  const dir = assertEvidenceDirSafe(evidenceDir, { repoRoot: root });
  const pack = {
    schema: 'syncnode-r564-wallet-connection-v1',
    status: 'CONNECTED',
    source: connectionSource,
    address,
    ownerBase58: address,
    bindingId,
    chainId,
    connectedAt: jobId ? new Date(jobCreatedAt).toISOString() : now(),
    production_e2e_success: false,
    note: connectionSource === WALLETCONNECT_NILE
      ? 'WalletConnect Nile callback only; not proof of Owner session, DeviceApproval, or USDT'
      : 'Provider callback only; not proof of V3 export, KeyVault, or USDT',
  };
  const text = `${JSON.stringify(pack, null, 2)}\n`;
  const id = jobId ?? randomUUID();
  const acl = defaultAcl();
  // Commit the per-event evidence before publishing the latest name.
  const written = writePrivateFileExclusive({
    dir,
    fileName: `wallet-connection-${jobCreatedAt ?? Date.now()}-${id}.json`,
    text,
    acl,
    repoRoot: root,
  });
  if (written.existed && acl.inspect(written.file).problems.length) {
    throw Object.assign(new Error('Existing connection archive failed ACL verification'), { code: 'ACL_FAILED' });
  }
  const fileName = 'wallet-connection.json';
  const latest = path.join(dir, fileName);
  const staged = path.join(dir, `.wallet-connection-${randomUUID()}.latest`);
  // Both names refer to the same ACL-verified file. Replacement keeps the previous
  // latest entry visible until the new hard link is ready.
  try {
    fs.linkSync(written.file, staged);
    fs.renameSync(staged, latest);
  } finally {
    if (fs.existsSync(staged)) fs.unlinkSync(staged);
  }
  return { file: latest, fileName, pack };
}
