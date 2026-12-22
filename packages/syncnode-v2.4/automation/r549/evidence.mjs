/**
 * R5.49 evidence disk writes — outside the git repo (SyncNodeEvidence/R549).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultAcl, ensurePrivateDir, pathSafetyProblems } from '../../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import { writePrivateFileExclusive } from '../../../sync-node-tron/scripts/local-wallet-setup-vault.mjs';

const pkg = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const repoRoot = path.resolve(pkg, '../..');

export function defaultR549EvidenceDir({ env = process.env } = {}) {
  return path.resolve(env.R549_EVIDENCE || path.join(env.USERPROFILE || env.HOME || '', 'SyncNodeEvidence', 'R549'));
}

export function assertEvidenceDirSafe(evidenceDir, { repoRoot: root = repoRoot } = {}) {
  const dir = path.resolve(evidenceDir);
  if (!path.isAbsolute(dir) || pathSafetyProblems(dir, { repoRoot: root }).length) {
    throw Object.assign(new Error('EVIDENCE_DIR_UNSAFE'), { code: 'EVIDENCE_DIR_UNSAFE' });
  }
  return dir;
}

/**
 * Write desensitized JSON evidence. Never include private keys.
 * @returns {{ file: string, fileName: string }}
 */
export function writeR549Evidence({
  evidenceDir = defaultR549EvidenceDir(),
  fileName,
  pack,
  env = process.env,
  repoRoot: root = repoRoot,
} = {}) {
  if (!fileName || typeof fileName !== 'string') throw Object.assign(new Error('INVALID_CONFIG'), { code: 'INVALID_CONFIG' });
  const dir = assertEvidenceDirSafe(evidenceDir, { repoRoot: root });
  ensurePrivateDir(dir, { acl: defaultAcl(), repoRoot: root });
  const body = { ...pack, evidenceDir: dir, writtenAt: new Date().toISOString() };
  // Strip full signed raw bodies unless explicitly requested.
  if (env.R549_INCLUDE_SIGNED_TX !== '1' && body.preparedSignedTx) {
    delete body.preparedSignedTx;
    body.preparedSignedTxIncluded = false;
  }
  if (env.R549_INCLUDE_SIGNED_TX !== '1' && body.preparedTx) {
    delete body.preparedTx;
    body.preparedTxIncluded = false;
  }
  const written = writePrivateFileExclusive({
    dir,
    fileName,
    text: `${JSON.stringify(body, null, 2)}\n`,
    acl: defaultAcl(),
    repoRoot: root,
  });
  return { file: written.file, fileName };
}

/** Test helper: in-memory evidence writer. */
export function createMemoryEvidenceWriter() {
  const files = new Map();
  return {
    files,
    write({ fileName, pack }) {
      const file = `/memory/R549/${fileName}`;
      files.set(file, pack);
      return { file, fileName };
    },
  };
}
