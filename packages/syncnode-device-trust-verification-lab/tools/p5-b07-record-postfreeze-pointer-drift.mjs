#!/usr/bin/env node
/**
 * Record known post-STEP01 pointer drift (STATUS/HANDOFF/GATES/REPORT)
 * after ERRATA-01 registration. Does NOT rewrite STEP01 freeze list.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const lab = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const b7 = path.join(lab, 'evidence', 'p5-device-trust-regression', 'batch07')
const freezePath = path.join(b7, '00-ANALYSIS-FREEZE', 'B07-STEP01-ANALYSIS-FROZEN-SHA256.txt')
const outDir = path.join(b7, '06-EVIDENCE-ERRATA')
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')

const map = Object.fromEntries(
  fs
    .readFileSync(freezePath, 'utf8')
    .trim()
    .split(/\n/)
    .map((l) => {
      const i = l.indexOf('  ')
      return [l.slice(i + 2), l.slice(0, i)]
    }),
)

const watch = [
  'batch07/STATUS.json',
  'batch07/05-INDEPENDENT-REVIEW/HANDOFF-TO-INDEPENDENT-REVIEWER.zh.md',
  'batch07/07-RELEASE-GATES/B07-GATES.json',
  'batch07/P5-BATCH07-REPORT.zh.md',
]

const files = watch.map((rel) => {
  const abs = path.join(b7, rel.slice('batch07/'.length))
  const current = sha(abs)
  const frozen = map[rel] ?? null
  return {
    rel,
    frozenSha256: frozen,
    currentSha256: current,
    matchesStep01Freeze: frozen === current,
    reason: 'ER07 errata pointer / formal phase status amendment after STEP01 freeze snapshot',
  }
})

const payload = {
  id: 'B07-POST-FREEZE-POINTER-DRIFT',
  status: 'DOCUMENTED_PENDING_REVIEW',
  independentAcceptance: 'PENDING',
  newErrataBatch: 'NOT_STARTED',
  step01FreezeListRewritten: false,
  historicalHashManifestsModified: false,
  instruction:
    'Independent reviewer must confirm all 4 drifts are traceable, match this registration, and did not alter historical test conclusions or K03/K04. Do NOT rewrite historical hashes. Do NOT treat known drift as integrity PASS. Do NOT start a new errata batch.',
  files,
  driftedCount: files.filter((f) => !f.matchesStep01Freeze).length,
}

fs.mkdirSync(outDir, {recursive: true})
const outJson = path.join(outDir, 'POST-FREEZE-POINTER-DRIFT.json')
fs.writeFileSync(outJson, JSON.stringify(payload, null, 2) + '\n')

// refresh SHA256SUMS-ERRATA-01 (exclude the sums file itself)
const all = []
;(function walk(d) {
  for (const e of fs.readdirSync(d, {withFileTypes: true})) {
    const f = path.join(d, e.name)
    if (e.isDirectory()) walk(f)
    else if (e.name !== 'SHA256SUMS-ERRATA-01') all.push(f)
  }
})(outDir)
all.sort()
const lines = all.map(
  (f) => `${sha(f)}  ${path.relative(outDir, f).split(path.sep).join('/')}`,
)
fs.writeFileSync(path.join(outDir, 'SHA256SUMS-ERRATA-01'), lines.join('\n') + '\n')
console.log(JSON.stringify({outJson, driftedCount: payload.driftedCount, errataFiles: all.length}, null, 2))
