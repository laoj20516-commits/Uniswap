import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT, ensurePhase04Dirs, log, loadVersionLock, sha256File, writeJson } from './phase04-lib.mjs'

ensurePhase04Dirs()
log({ event: 'P04_INTEGRITY_START' })

const vl = loadVersionLock()
const items = []
for (const r of vl.resources) {
  if (!r.archivePath) {
    items.push({
      id: r.id,
      name: r.name,
      status: r.acquisitionStatus === 'BLOCKED' ? 'SKIP_BLOCKED' : 'NO_ARCHIVE',
      match: null,
    })
    continue
  }
  const abs = join(ROOT, r.archivePath)
  if (!existsSync(abs)) {
    items.push({ id: r.id, status: 'MISSING_FILE', match: false, expected: r.sha256 })
    continue
  }
  const got = sha256File(abs)
  items.push({
    id: r.id,
    name: r.name,
    status: got === r.sha256 ? 'MATCH' : 'MISMATCH',
    match: got === r.sha256,
    expected: r.sha256,
    actual: got,
    archivePath: r.archivePath,
  })
}

const acquired = items.filter((i) => i.status === 'MATCH' || i.status === 'MISMATCH')
const mismatches = items.filter((i) => i.status === 'MISMATCH' || i.status === 'MISSING_FILE')
const report = {
  id: 'ARCHIVE-INTEGRITY-RECHECK',
  updatedAt: new Date().toISOString(),
  checked: acquired.length,
  matched: items.filter((i) => i.status === 'MATCH').length,
  mismatched: mismatches.length,
  skippedBlocked: items.filter((i) => i.status === 'SKIP_BLOCKED').length,
  result: mismatches.length === 0 ? 'PASS' : 'FAIL',
  items,
}

writeJson('evidence/phase04/ARCHIVE-INTEGRITY.json', report)
log({ event: 'P04_INTEGRITY_DONE', result: report.result })
console.log(JSON.stringify({ result: report.result, matched: report.matched, mismatched: report.mismatched }, null, 2))
if (report.result !== 'PASS') process.exitCode = 1
