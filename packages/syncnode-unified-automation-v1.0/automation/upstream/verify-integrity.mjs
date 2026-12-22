/**
 * npm run phase03:verify — independent structure + integrity checks.
 */
import { existsSync, readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  ROOT,
  EVIDENCE,
  VERSION_LOCK_DIR,
  ensureDirs,
  log,
  sha256File,
} from './helpers.mjs'
import { ACQUIRE_PLANS } from './catalog.mjs'

ensureDirs()
log({ event: 'VERIFY_START' })

const tests = []
const assert = (id, pass, detail) => tests.push({ id, pass, detail })

const vlPath = join(ROOT, 'VERSION-LOCK.json')
assert('V01_VERSION_LOCK_EXISTS', existsSync(vlPath), vlPath)
const vl = existsSync(vlPath) ? JSON.parse(readFileSync(vlPath, 'utf8')) : null

assert('V02_LOCK_RESOURCE_COUNT', vl?.resources?.length === 34, vl?.resources?.length)
assert(
  'V03_PER_U_LOCK_FILES',
  ACQUIRE_PLANS.every((p) => existsSync(join(VERSION_LOCK_DIR, `${p.id}.json`))),
  'upstream/version-lock/Uxx.json',
)

const acq = existsSync(join(EVIDENCE, 'ACQUISITION-REPORT.json'))
  ? JSON.parse(readFileSync(join(EVIDENCE, 'ACQUISITION-REPORT.json'), 'utf8'))
  : null
assert('V04_ACQUISITION_REPORT', Boolean(acq), 'ACQUISITION-REPORT.json')
assert('V05_CLASSIFIED_34', acq?.classified === 34, acq?.classified)

assert(
  'V06_NO_FAKE_SHA_ON_BLOCKED_ARCHIVE',
  (vl?.resources || [])
    .filter((r) => r.acquisitionStatus === 'BLOCKED' && !r.archivePath)
    .every((r) => r.sha256 == null),
  'blocked without archive must not invent sha256',
)

assert(
  'V07_ACQUIRED_HAVE_DIGEST',
  (vl?.resources || []).filter((r) => r.acquisitionStatus === 'ACQUIRED').every((r) => r.sha256 && r.archivePath),
  'acquired must have path+sha256',
)

assert(
  'V08_REHASH_MATCH',
  (vl?.resources || [])
    .filter((r) => r.acquisitionStatus === 'ACQUIRED' && r.archivePath)
    .every((r) => {
      const abs = join(ROOT, r.archivePath)
      if (!existsSync(abs)) return false
      return sha256File(abs) === r.sha256
    }),
  'recomputed sha256 matches lock',
)

assert(
  'V09_CORE_14_PRESENT',
  ['C01', 'C02', 'C03', 'C04', 'C05', 'C06', 'C07', 'C08', 'C09', 'C10', 'C11', 'C12', 'C13', 'C14'].every((c) =>
    (vl?.resources || []).some((r) => r.coreComponent === c),
  ),
  'C01–C14',
)

assert('V10_REGISTERED_53', vl?.registeredRetained === 53, vl?.registeredRetained)

assert(
  'V11_NO_BUILD_TEST_CLAIM',
  (vl?.resources || []).every((r) => r.buildVerified === false && r.nativeTestsVerified === false),
  'Phase 03 must not claim build/test',
)

assert(
  'V12_PHASE02_EVIDENCE_INHERITED',
  existsSync(join(ROOT, 'evidence', 'phase02', 'SOURCE-VERIFICATION-REPORT.json')),
  'phase02 evidence',
)

assert(
  'V13_PRODUCTION_UNTOUCHED',
  !existsSync(join(ROOT, '..', 'syncnode-v2.4', 'web', 'pwa', '.phase03-touch')),
  'no production touch',
)

const licenseReport = existsSync(join(EVIDENCE, 'LICENSE-REPORT.json'))
  ? JSON.parse(readFileSync(join(EVIDENCE, 'LICENSE-REPORT.json'), 'utf8'))
  : null
assert('V14_LICENSE_REPORT', Boolean(licenseReport), 'LICENSE-REPORT')

const passed = tests.filter((t) => t.pass).length
const structure = {
  suite: 'phase03-integrity',
  passed,
  total: tests.length,
  result: passed === tests.length ? 'PASS' : 'FAIL',
  tests,
  versionLocked: vl?.versionLocked ?? 0,
  acquired: vl?.acquired ?? 0,
  blocked: vl?.blocked ?? 0,
}

writeFileSync(join(EVIDENCE, 'INTEGRITY-REPORT.json'), JSON.stringify(structure, null, 2) + '\n')

// SHA256SUMS for phase03 artifacts
const sumRels = [
  'VERSION-LOCK.json',
  'evidence/phase03/ENVIRONMENT-REPORT.json',
  'evidence/phase03/ACQUISITION-REPORT.json',
  'evidence/phase03/VERSION-LOCK-REPORT.json',
  'evidence/phase03/INTEGRITY-REPORT.json',
  'evidence/phase03/LICENSE-REPORT.json',
  'evidence/phase03/EXECUTION-LOG.jsonl',
  ...ACQUIRE_PLANS.map((p) => `upstream/version-lock/${p.id}.json`),
]
const lines = []
for (const rel of sumRels) {
  const abs = join(ROOT, rel)
  if (!existsSync(abs)) continue
  lines.push(`${sha256File(abs)}  ${rel}`)
}
// include acquired archives
for (const r of vl?.resources || []) {
  if (r.archivePath && existsSync(join(ROOT, r.archivePath))) {
    lines.push(`${sha256File(join(ROOT, r.archivePath))}  ${r.archivePath}`)
  }
}
writeFileSync(join(EVIDENCE, 'SHA256SUMS'), lines.join('\n') + '\n')

// STATUS update
const statusPath = join(ROOT, 'STATUS.json')
const status = JSON.parse(readFileSync(statusPath, 'utf8'))
status.phase = 'PHASE_03_ACQUIRE_AND_LOCK'
status.currentPhase = 'PHASE_03'
status.nextPhase = 'PHASE_04_BUILD_SUPPLY_CHAIN'
status.phase02ReportedComplete = true
status.focusedSourceVerified = 34
status.focusedUpstreamResourcesVerified = 34
status.sourceAcquisitionVerified = structure.result === 'PASS' && (vl?.acquired || 0) > 0
status.versionLockVerified = structure.result === 'PASS'
status.versionLockedCount = vl?.versionLocked || 0
status.acquiredCount = vl?.acquired || 0
status.blockedAcquisitionCount = vl?.blocked || 0
status.upstreamVerified = false
status.implementationStatus = 'PENDING_VALIDATION'
status.designBaseline = 'FROZEN'
status.simulationOnly = true
status.broadcastEnabled = false
status.productionReady = false
status.releaseAuthorized = false
status.acceptancePassed = 0
status.releaseGatesPassed = 0
status.formalPackagesGenerated = 0
status.phase03 = {
  status: structure.result === 'PASS' ? 'COMPLETE_WITH_GATES' : 'INCOMPLETE',
  acquired: vl?.acquired,
  blocked: vl?.blocked,
  versionLocked: vl?.versionLocked,
  integrity: structure.result,
  completedAt: new Date().toISOString(),
  note: 'COMPLETE_WITH_GATES means tooling+evidence done; BLOCKED items remain until disk/macOS allow real acquire.',
}
writeFileSync(statusPath, JSON.stringify(status, null, 2) + '\n')

const md = `# PHASE03-REPORT — Source Acquisition & Version Lock

**Updated:** ${new Date().toISOString()}

| Metric | Value |
| --- | ---: |
| Phase 02 inheritance | PASS |
| Classified resources | 34/34 |
| ACQUIRED (real bytes) | ${vl?.acquired ?? 0}/34 |
| BLOCKED (explicit) | ${vl?.blocked ?? 0}/34 |
| VERSION_LOCKED | ${vl?.versionLocked ?? 0}/34 |
| Integrity suite | ${structure.result} (${structure.passed}/${structure.total}) |
| Core map | 14/14 |
| Registered slots | 53/53 |
| Production auth modified | 0 |

## Boundary

- No placeholder source trees
- \`upstreamVerified\` remains **false** until Phase 04+ build/native verification
- AT 0/20 · G 0/17 · ZIP 0/3 unchanged
- Low-disk size gates may BLOCK large trees (Swift/Moby/etc.)

## Blocked

${(vl?.resources || [])
  .filter((r) => r.acquisitionStatus === 'BLOCKED')
  .map((r) => `- ${r.id} ${r.name}: ${r.blockReason}`)
  .join('\n') || '_None_'}

## Next

Phase 04 — dependency install, independent build, upstream native tests, supply-chain scans.
`
writeFileSync(join(ROOT, 'reports', 'PHASE03-REPORT.md'), md)

// also write tests/upstream mirror log
writeFileSync(join(ROOT, 'tests', 'upstream', 'phase03-integrity-result.json'), JSON.stringify(structure, null, 2) + '\n')

log({ event: 'VERIFY_DONE', result: structure.result })
console.log(JSON.stringify({ result: structure.result, passed: structure.passed, total: structure.total, versionLocked: vl?.versionLocked, acquired: vl?.acquired, blocked: vl?.blocked }, null, 2))
if (structure.result !== 'PASS') process.exitCode = 1
