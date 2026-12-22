import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  ROOT,
  EVIDENCE,
  ensurePhase04Dirs,
  log,
  writeJson,
  sha256File,
  loadVersionLock,
  CORE_IDS,
  PHASE04_MATRIX,
} from './phase04-lib.mjs'

ensurePhase04Dirs()
log({ event: 'P04_VERIFY_START' })

function load(rel) {
  const p = join(ROOT, rel)
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null
}

const env = load('evidence/phase04/ENVIRONMENT-REPORT.json')
const integ = load('evidence/phase04/ARCHIVE-INTEGRITY.json')
const deps = load('evidence/phase04/DEPENDENCY-REPORT.json')
const lic = load('evidence/phase04/LICENSE-REPORT.json')
const build = load('evidence/phase04/BUILD-REPORT.json')
const tests = load('evidence/phase04/NATIVE-TEST-REPORT.json')
const sec = load('evidence/phase04/SECURITY-REPORT.json')
const vl = loadVersionLock()

const testsSuite = []
const assert = (id, pass, detail) => testsSuite.push({ id, pass, detail })

assert('T01_ENV_REPORT', Boolean(env), 'ENVIRONMENT-REPORT')
assert('T02_P03_INHERIT', env?.phase03Inheritance?.acquired === 33, env?.phase03Inheritance)
assert('T03_ARCHIVE_INTEGRITY', integ?.result === 'PASS', integ?.result)
assert('T04_DEPS_REPORT', Boolean(deps), 'DEPENDENCY-REPORT')
assert('T05_LICENSE_REPORT', Boolean(lic) && lic.recorded >= 20, lic?.recorded)
assert('T06_BUILD_REPORT', Boolean(build), 'BUILD-REPORT')
assert('T07_TEST_REPORT', Boolean(tests), 'NATIVE-TEST-REPORT')
assert('T08_SECURITY_REPORT', Boolean(sec), 'SECURITY-REPORT')
assert('T09_SBOM_OR_ATTEMPTED', Boolean(sec?.sbom), sec?.sbom)
assert('T10_NO_FALSE_SUPPLY_CHAIN_VERIFIED', sec?.supplyChainVerified === false, 'must remain false')
assert('T11_U29_STILL_BLOCKED', (build?.results || []).some((r) => r.id === 'U29' && r.status === 'BLOCKED'), 'U29')
assert('T12_PRODUCTION_UNTOUCHED', !existsSync(join(ROOT, '..', 'syncnode-v2.4', 'web', 'pwa', '.phase04-touch')), 'prod')

// Core readiness matrix
const coreReadiness = []
for (const c of CORE_IDS) {
  const m = PHASE04_MATRIX.find((x) => x.core === c)
  const id = m?.id
  const dep = (deps?.results || []).find((r) => r.id === id)
  const b = (build?.results || []).find((r) => r.id === id)
  const t = (tests?.results || []).find((r) => r.id === id)
  let status = 'NOT_READY'
  if (id === 'U34' && (b?.runtimeVerified || t?.nativeTestsVerified)) status = 'READY_RUNTIME'
  else if (b?.applicabilityVerified) status = 'READY_STANDARD'
  else if (t?.nativeTestsVerified && (b?.buildVerified || b?.status === 'BUILD_N_A_PREBUILT' || dep?.depsInstalled))
    status = 'READY_TESTED'
  else if (dep?.depsInstalled && b?.buildVerified) status = 'READY_BUILT'
  else if (dep?.depsInstalled) status = 'DEPS_ONLY'
  else if (b?.status?.startsWith('BLOCKED') || b?.status?.startsWith('DEFERRED')) status = b.status
  else status = 'PENDING'
  coreReadiness.push({
    core: c,
    upstreamId: id,
    status,
    depsInstalled: Boolean(dep?.depsInstalled),
    buildVerified: Boolean(b?.buildVerified || b?.runtimeVerified || b?.applicabilityVerified),
    nativeTestsVerified: Boolean(t?.nativeTestsVerified),
  })
}

const coreReadyCount = coreReadiness.filter((c) =>
  ['READY_TESTED', 'READY_BUILT', 'READY_RUNTIME', 'READY_STANDARD'].includes(c.status),
).length

writeJson('evidence/phase04/CORE-READINESS.json', {
  id: 'CORE-READINESS',
  updatedAt: new Date().toISOString(),
  ready: coreReadyCount,
  required: 14,
  components: coreReadiness,
  note: 'Phase 04 readiness ≠ Phase 05 business integration.',
})

// Upstream acceptance matrix
const upstream = vl.resources.map((r) => {
  const dep = (deps?.results || []).find((x) => x.id === r.id)
  const b = (build?.results || []).find((x) => x.id === r.id)
  const t = (tests?.results || []).find((x) => x.id === r.id)
  return {
    id: r.id,
    name: r.name,
    acquisition: r.acquisitionStatus,
    versionLocked: r.versionLocked,
    deps: dep?.status || 'UNKNOWN',
    build: b?.status || 'UNKNOWN',
    test: t?.status || 'UNKNOWN',
    accepted: Boolean(
      (t?.nativeTestsVerified) ||
        b?.applicabilityVerified ||
        b?.runtimeVerified ||
        (r.acquisitionStatus === 'ACQUIRED' && (dep?.status === 'N_A_NO_PACKAGE_INSTALL' || dep?.status === 'DEFERRED_THIS_ROUND') && false),
    ),
  }
})

writeJson('evidence/phase04/UPSTREAM-ACCEPTANCE.json', {
  id: 'UPSTREAM-ACCEPTANCE',
  updatedAt: new Date().toISOString(),
  accepted: upstream.filter((u) => u.accepted).length,
  total: 34,
  resources: upstream,
  note: 'accepted only when real test/runtime/standard applicability evidence exists.',
})

const blockers = [
  {
    id: 'U29',
    reason: 'SDK_REQUIRES_MACOS_XCODE',
    phase: 'PHASE_03_CARRYFORWARD',
  },
  {
    id: 'DOCKER',
    reason: 'DOCKER_DAEMON_STOPPED',
    affects: ['U19', 'U20', 'U21', 'U10_runtime'],
  },
  {
    id: 'HEAVY_COMPILE_DEFERRED',
    reason: 'OpenSSL/SQLite full compile deferred',
    affects: ['U04', 'U06'],
  },
]
writeJson('evidence/phase04/BLOCKERS.json', {
  id: 'BLOCKERS',
  updatedAt: new Date().toISOString(),
  blockers,
})

assert('T13_CORE_READINESS_FILE', existsSync(join(ROOT, 'evidence/phase04/CORE-READINESS.json')), 'CORE-READINESS')
assert('T14_NOT_CLAIM_14_READY', coreReadyCount < 14, `ready=${coreReadyCount} must not silently claim 14/14`)

const passed = testsSuite.filter((t) => t.pass).length
const suite = {
  suite: 'phase04-verify',
  passed,
  total: testsSuite.length,
  result: passed === testsSuite.length ? 'PASS' : 'FAIL',
  tests: testsSuite,
  coreReadyCount,
  depsInstalled: deps?.depsInstalled ?? 0,
  nativeTestsPassed: tests?.passed ?? 0,
}

writeJson('evidence/phase04/VERIFY-SUITE.json', suite)

// STATUS update — honest
const statusPath = join(ROOT, 'STATUS.json')
const status = JSON.parse(readFileSync(statusPath, 'utf8'))
status.designBaseline = 'FROZEN'
status.implementationStatus = 'PENDING_VALIDATION'
status.currentPhase = 'PHASE_04'
status.phase = 'PHASE_04_BUILD_SUPPLY_CHAIN'
status.nextPhase = 'PHASE_05_CORE_COMPONENT_INTEGRATION'
status.phase01 = 'REPORTED_COMPLETE'
status.phase02 = { ...(status.phase02 || {}), status: 'REPORTED_COMPLETE' }
status.phase03 = {
  status: 'COMPLETED_WITH_BLOCKER',
  acquired: 33,
  versionLocked: 33,
  blockedResources: ['U29'],
  integrity: 'PASS',
  completedAt: status.phase03?.completedAt || null,
  note: 'U29 XCTest blocked without macOS/Xcode — not full pass.',
}
status.blockedResources = ['U29']
status.dependencyInstallationVerified = (deps?.depsInstalled || 0) > 0
status.upstreamBuildVerified = false
status.upstreamNativeTestsVerified = false
status.supplyChainVerified = false
status.upstreamVerified = false
status.coreComponentsReady = coreReadyCount
status.coreComponentsRequired = 14
status.sbomGenerated = Boolean(sec?.sbom?.generated)
status.acceptancePassed = 0
status.acceptanceTotal = 20
status.releaseGatesPassed = 0
status.releaseGatesTotal = 17
status.formalPackagesGenerated = 0
status.formalPackagesRequired = 3
status.simulationOnly = true
status.realWalletAccess = false
status.broadcastEnabled = false
status.productionReady = false
status.releaseAuthorized = false
status.phase04 = {
  status: suite.result === 'PASS' ? 'COMPLETE_WITH_BLOCKERS' : 'INCOMPLETE',
  verifySuite: suite.result,
  coreReadyCount,
  depsInstalled: deps?.depsInstalled ?? 0,
  nativeTestsPassed: tests?.passed ?? 0,
  sbomGenerated: Boolean(sec?.sbom?.generated),
  osvScanned: Boolean(sec?.osv?.scanned),
  completedAt: new Date().toISOString(),
  note: 'COMPLETE_WITH_BLOCKERS — Docker/macOS/heavy compile gaps remain; upstreamVerified stays false.',
}
writeFileSync(statusPath, JSON.stringify(status, null, 2) + '\n')

// SHA256SUMS
const sumFiles = [
  'evidence/phase04/ENVIRONMENT-REPORT.json',
  'evidence/phase04/ARCHIVE-INTEGRITY.json',
  'evidence/phase04/DEPENDENCY-REPORT.json',
  'evidence/phase04/LICENSE-REPORT.json',
  'evidence/phase04/BUILD-REPORT.json',
  'evidence/phase04/NATIVE-TEST-REPORT.json',
  'evidence/phase04/SECURITY-REPORT.json',
  'evidence/phase04/CORE-READINESS.json',
  'evidence/phase04/UPSTREAM-ACCEPTANCE.json',
  'evidence/phase04/BLOCKERS.json',
  'evidence/phase04/VERIFY-SUITE.json',
  'BUILD-METADATA.json',
]
if (existsSync(join(ROOT, 'SBOM.json'))) sumFiles.push('SBOM.json')
const lines = []
for (const rel of sumFiles) {
  const abs = join(ROOT, rel)
  if (existsSync(abs)) lines.push(`${sha256File(abs)}  ${rel}`)
}
writeFileSync(join(EVIDENCE, 'SHA256SUMS'), lines.join('\n') + '\n')

console.log(
  JSON.stringify(
    {
      result: suite.result,
      passed: suite.passed,
      total: suite.total,
      coreReadyCount,
      depsInstalled: deps?.depsInstalled,
      nativeTestsPassed: tests?.passed,
    },
    null,
    2,
  ),
)
log({ event: 'P04_VERIFY_DONE', result: suite.result })
if (suite.result !== 'PASS') process.exitCode = 1
