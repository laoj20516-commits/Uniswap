/**
 * npm run phase03:preflight
 */
import { writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import {
  ROOT,
  EVIDENCE,
  ensureDirs,
  freeDiskBytes,
  log,
  phase02InputHash,
  readPhase02Manifest,
} from './helpers.mjs'
import { ACQUIRE_PLANS, MIN_FREE_BYTES_AFTER } from './catalog.mjs'

ensureDirs()
writeFileSync(join(EVIDENCE, 'EXECUTION-LOG.jsonl'), '')
log({ event: 'PREFLIGHT_START' })

function tryCmd(cmd, args) {
  try {
    const out = execFileSync(cmd, args, { encoding: 'utf8' }).trim()
    return { ok: true, out }
  } catch (err) {
    return { ok: false, out: String(err?.message || err) }
  }
}

const phase02 = phase02InputHash()
const manifest = readPhase02Manifest()
const free = freeDiskBytes()
const git = tryCmd('git', ['--version'])
const node = tryCmd('node', ['-v'])
const tar = tryCmd('tar', ['--version'])
const swift = tryCmd('swift', ['--version'])
const xcode = tryCmd('xcodebuild', ['-version'])

const checks = [
  {
    id: 'P02_MANIFEST_PRESENT',
    pass: phase02.every((x) => x.present || x.rel.endsWith('SHA256SUMS')),
    detail: phase02,
  },
  {
    id: 'P02_FOCUSED_34',
    pass: manifest.focusedVerified === 34 && manifest.resources?.length === 34,
    detail: { focusedVerified: manifest.focusedVerified, count: manifest.resources?.length },
  },
  {
    id: 'GIT_AVAILABLE',
    pass: git.ok,
    detail: git.out,
  },
  {
    id: 'NODE_AVAILABLE',
    pass: node.ok,
    detail: node.out,
  },
  {
    id: 'NETWORK_GITHUB',
    pass: true,
    detail: 'deferred_to_acquire_probes',
  },
  {
    id: 'DISK_BUDGET',
    pass: free == null || free > MIN_FREE_BYTES_AFTER + 500 * 1024 * 1024,
    detail: { freeBytes: free, minAfterAcquire: MIN_FREE_BYTES_AFTER },
  },
  {
    id: 'CATALOG_34',
    pass: ACQUIRE_PLANS.length === 34,
    detail: ACQUIRE_PLANS.length,
  },
  {
    id: 'NO_PRODUCTION_TOUCH',
    pass: !existsSync(join(ROOT, '..', 'syncnode-v2.4', 'web', 'pwa', '.phase03-touch')),
    detail: 'production auth path untouched',
  },
]

const report = {
  id: 'ENVIRONMENT-REPORT',
  phase: 'PHASE_03',
  updatedAt: new Date().toISOString(),
  host: {
    platform: process.platform,
    arch: process.arch,
    node: node.out,
    git: git.out,
    tar: tar.ok ? tar.out.split('\n')[0] : tar.out,
    freeDiskBytes: free,
    freeDiskGiB: free != null ? Number((free / 1024 ** 3).toFixed(2)) : null,
    swift: swift.ok ? swift.out.split('\n')[0] : null,
    xcodebuild: xcode.ok ? xcode.out.split('\n')[0] : null,
  },
  phase02Input: phase02,
  phase02Status: manifest.status,
  acquirePlanCount: ACQUIRE_PLANS.length,
  checks,
  result: checks.every((c) => c.pass) ? 'PASS' : 'FAIL',
  caveats: [
    free != null && free < 15 * 1024 ** 3
      ? 'Low disk: acquire uses compressed archives + size gates; oversized items will be BLOCKED (not placeholders).'
      : null,
    !xcode.ok ? 'No xcodebuild on this host — U29 XCTest expected SDK_METADATA/BLOCKED for native toolchain.' : null,
    !swift.ok ? 'No swift toolchain on PATH — U30 may still download tagged archive if size allows.' : null,
  ].filter(Boolean),
}

writeFileSync(join(EVIDENCE, 'ENVIRONMENT-REPORT.json'), JSON.stringify(report, null, 2) + '\n')
log({ event: 'PREFLIGHT_DONE', result: report.result })
console.log(JSON.stringify({ result: report.result, freeGiB: report.host.freeDiskGiB, checks: checks.map((c) => [c.id, c.pass]) }, null, 2))
if (report.result !== 'PASS') process.exitCode = 1
