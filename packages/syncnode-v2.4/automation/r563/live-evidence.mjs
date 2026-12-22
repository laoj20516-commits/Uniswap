import path from 'node:path';
import { writeR549Evidence, assertEvidenceDirSafe } from '../r549/evidence.mjs';

export function defaultR563EvidenceDir({ env = process.env } = {}) {
  return path.resolve(env.R563_EVIDENCE || path.join(env.USERPROFILE || env.HOME || '', 'SyncNodeEvidence', 'R563'));
}

export function writeR563Evidence({
  evidenceDir,
  fileName,
  pack,
  env = process.env,
} = {}) {
  const dir = assertEvidenceDirSafe(evidenceDir || defaultR563EvidenceDir({ env }));
  return writeR549Evidence({
    evidenceDir: dir,
    fileName,
    pack: { ...pack, edition: 'R5.63-LIVE' },
    env,
  });
}
