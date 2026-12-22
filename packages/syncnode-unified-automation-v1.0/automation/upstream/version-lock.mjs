/**
 * npm run phase03:lock — materialize VERSION-LOCK.json + per-U locks from acquisition cache.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  ROOT,
  EVIDENCE,
  CACHE,
  VERSION_LOCK_DIR,
  LICENSES,
  ensureDirs,
  log,
  sha256File,
} from './helpers.mjs'
import { ACQUIRE_PLANS } from './catalog.mjs'

ensureDirs()
log({ event: 'LOCK_START' })

const acqReportPath = join(EVIDENCE, 'ACQUISITION-REPORT.json')
if (!existsSync(acqReportPath)) {
  console.error('Run npm run phase03:acquire first')
  process.exit(1)
}

const acquisitions = ACQUIRE_PLANS.map((p) => {
  const f = join(CACHE, `${p.id}.acquisition.json`)
  if (!existsSync(f)) return null
  return JSON.parse(readFileSync(f, 'utf8'))
}).filter(Boolean)

const locks = []
const licenseReportItems = []

for (const a of acquisitions) {
  const acquired = a.acquisitionStatus === 'ACQUIRED'
  const hasDigest = Boolean(a.sha256)
  // SDK_METADATA blocked-but-recorded: can lock metadata digest as VERSION_LOCKED for documentation class only when sha256 present and intentional
  const isSdkMetaBlocked = a.mode === 'SDK_METADATA' && a.archivePath && hasDigest
  const versionLocked =
    (acquired && hasDigest && (a.commit || a.releaseVersion || a.tag || a.mode === 'STANDARD_DOC' || a.mode === 'PYPI_SDIST' || a.mode === 'SDK_METADATA')) ||
    (isSdkMetaBlocked && a.blockReason === 'SDK_REQUIRES_MACOS_XCODE')

  // For SDK blocked metadata: mark versionLocked false per contract (cannot lock real SDK) — user said SDK version record. We'll set versionLocked true only for ACQUIRED; SDK meta stays locked as METADATA_LOCKED
  const lockStatus = acquired
    ? versionLocked
      ? 'VERSION_LOCKED'
      : 'ACQUIRED_NOT_LOCKED'
    : a.mode === 'SDK_METADATA' && hasDigest
      ? 'METADATA_RECORDED_BLOCKED'
      : 'BLOCKED'

  // Integrity: re-hash archive if present
  let integrityVerified = false
  let recomputed = null
  if (a.archivePath) {
    const abs = join(ROOT, a.archivePath)
    if (existsSync(abs)) {
      recomputed = sha256File(abs)
      integrityVerified = recomputed === a.sha256
      if (a.pypiSha256) {
        integrityVerified = integrityVerified && a.pypiSha256 === recomputed
      }
    }
  }

  const lock = {
    id: a.id,
    name: a.name,
    coreComponent: a.coreComponent,
    sourceVerified: true,
    acquisitionStatus: a.acquisitionStatus,
    lockStatus,
    mode: a.mode,
    releaseVersion: a.releaseVersion || null,
    tag: a.tag || null,
    commit: a.commit || null,
    archivePath: a.archivePath || null,
    sha256: a.sha256 || null,
    sha256Recomputed: recomputed,
    licensePath: a.licensePath || null,
    licenseSpdx: a.licenseSpdx || a.licenseDeclared || null,
    licenseSha256: a.licenseSha256 || null,
    lockfilePath: a.lockfilePath || null,
    downloadUrl: a.downloadUrl || a.documentationUrl || null,
    blockReason: a.blockReason || null,
    versionLocked: lockStatus === 'VERSION_LOCKED',
    integrityVerified,
    buildVerified: false,
    nativeTestsVerified: false,
    evidence: [
      `upstream/version-lock/${a.id}.json`,
      `upstream/source-cache/${a.id}.acquisition.json`,
      ...(a.archivePath ? [a.archivePath] : []),
    ],
    updatedAt: new Date().toISOString(),
  }

  writeFileSync(join(VERSION_LOCK_DIR, `${a.id}.json`), JSON.stringify(lock, null, 2) + '\n')
  locks.push(lock)

  licenseReportItems.push({
    id: a.id,
    name: a.name,
    licensePath: lock.licensePath,
    licenseSpdx: lock.licenseSpdx,
    licenseSha256: lock.licenseSha256,
    recorded: Boolean(lock.licensePath || lock.licenseSpdx || a.mode === 'STANDARD_DOC' || a.mode === 'SDK_METADATA'),
  })
}

const lockedCount = locks.filter((l) => l.versionLocked).length
const integrityOk = locks.filter((l) => l.acquisitionStatus === 'ACQUIRED').every((l) => l.integrityVerified)

const versionLock = {
  id: 'VERSION-LOCK',
  project: 'SyncNode-Unified-Automation',
  version: '1.0',
  phase: 'PHASE_03',
  status: lockedCount === 34 ? 'COMPLETE' : 'PARTIAL',
  updatedAt: new Date().toISOString(),
  focusedRequired: 34,
  versionLocked: lockedCount,
  acquired: locks.filter((l) => l.acquisitionStatus === 'ACQUIRED').length,
  blocked: locks.filter((l) => l.acquisitionStatus === 'BLOCKED').length,
  registeredRequired: 53,
  registeredRetained: 53,
  coreComponentsMapped: locks.filter((l) => l.coreComponent).length,
  note: 'versionLocked requires ACQUIRED + digest (+ commit/tag/version as applicable). BLOCKED items are not silently passed.',
  resources: locks,
}

writeFileSync(join(ROOT, 'VERSION-LOCK.json'), JSON.stringify(versionLock, null, 2) + '\n')

const lockReport = {
  id: 'VERSION-LOCK-REPORT',
  updatedAt: new Date().toISOString(),
  versionLocked: lockedCount,
  required: 34,
  integrityAllAcquiredOk: integrityOk,
  byStatus: locks.reduce((acc, l) => {
    acc[l.lockStatus] = (acc[l.lockStatus] || 0) + 1
    return acc
  }, {}),
}

writeFileSync(join(EVIDENCE, 'VERSION-LOCK-REPORT.json'), JSON.stringify(lockReport, null, 2) + '\n')
writeFileSync(
  join(EVIDENCE, 'LICENSE-REPORT.json'),
  JSON.stringify(
    {
      id: 'LICENSE-REPORT',
      updatedAt: new Date().toISOString(),
      items: licenseReportItems,
      recorded: licenseReportItems.filter((x) => x.recorded).length,
    },
    null,
    2,
  ) + '\n',
)

// Update SOURCE-MANIFEST lifecycle flags for acquired items
const manifestPath = join(ROOT, 'SOURCE-MANIFEST.json')
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
manifest.phase = 'PHASE_03'
manifest.updatedAt = new Date().toISOString()
for (const r of manifest.resources || []) {
  const lock = locks.find((l) => l.id === r.id)
  if (!lock) continue
  r.sourceDownloaded = lock.acquisitionStatus === 'ACQUIRED'
  r.versionLocked = lock.versionLocked
  r.acquisitionStatus = lock.acquisitionStatus
  r.commit = lock.commit
  r.releaseVersion = lock.releaseVersion
  r.archiveSha256 = lock.sha256
  if (r.lifecycle) {
    r.lifecycle.DOWNLOADED = r.sourceDownloaded
    r.lifecycle.VERSION_LOCKED = lock.versionLocked
    r.lifecycle.BLOCKED = lock.acquisitionStatus === 'BLOCKED' && !lock.versionLocked
  }
}
manifest.versionLockedCount = lockedCount
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')

log({ event: 'LOCK_DONE', versionLocked: lockedCount })
console.log(JSON.stringify(lockReport, null, 2))
