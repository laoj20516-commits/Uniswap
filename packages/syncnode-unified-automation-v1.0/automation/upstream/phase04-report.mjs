import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT, ensurePhase04Dirs, log } from './phase04-lib.mjs'

ensurePhase04Dirs()
log({ event: 'P04_REPORT_START' })

function load(rel) {
  const p = join(ROOT, rel)
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : {}
}

const env = load('evidence/phase04/ENVIRONMENT-REPORT.json')
const integ = load('evidence/phase04/ARCHIVE-INTEGRITY.json')
const deps = load('evidence/phase04/DEPENDENCY-REPORT.json')
const tests = load('evidence/phase04/NATIVE-TEST-REPORT.json')
const sec = load('evidence/phase04/SECURITY-REPORT.json')
const core = load('evidence/phase04/CORE-READINESS.json')
const verify = load('evidence/phase04/VERIFY-SUITE.json')

const gaps = (env.gaps || [])
  .map((g) => `- ${g.id}: ${typeof g.detail === 'string' ? g.detail : JSON.stringify(g.detail)}`)
  .join('\n')

const md = `# PHASE04-REPORT — Dependency, Build, Test & Supply Chain

**Updated:** ${new Date().toISOString()}

| Metric | Value |
| --- | ---: |
| Phase 03 status | COMPLETED_WITH_BLOCKER (U29) |
| Archive integrity recheck | ${integ.result || 'N/A'} (${integ.matched || 0} matched) |
| Deps installed (attempt queue) | ${deps.depsInstalled || 0} |
| Native/smoke tests passed | ${tests.passed || 0} |
| Core readiness | ${core.ready || 0}/14 |
| SBOM generated | ${sec.sbom?.generated ? 'yes' : 'no'} |
| OSV scanned | ${sec.osv?.scanned ? 'yes' : 'no'} |
| Scorecard full | deferred |
| Sigstore full | deferred |
| Verify suite | ${verify.result || 'N/A'} (${verify.passed || 0}/${verify.total || 0}) |
| upstreamVerified | false |
| AT / G / ZIP | 0/20 · 0/17 · 0/3 |
| Production auth modified | 0 |

## Environment gaps

${gaps || '_See ENVIRONMENT-REPORT_'}

## Blockers retained

- **U29 XCTest** — macOS/Xcode required
- **Docker daemon** — stopped (U19–U21)
- Heavy compile deferred — OpenSSL / SQLite
- Go binary builds deferred — OPA / OpenBao

## Boundary

- Smoke/import tests ≠ full upstream native suite claims
- SBOM/OSV execution ≠ supplyChainVerified
- Core readiness ≠ Phase 05 business integration
- No production DeviceApproval / Owner path changes

## Next

Phase 05 — 14 core component lab integration (XState scheduler, OPA, crypto, persistence, evidence).
`

writeFileSync(join(ROOT, 'reports', 'PHASE04-REPORT.md'), md)
console.log('Wrote reports/PHASE04-REPORT.md')
log({ event: 'P04_REPORT_DONE' })
