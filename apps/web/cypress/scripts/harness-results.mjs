/**
 * Cypress harness run artifacts — same layout as `packages/smart-order-router/.tmp`:
 *
 *   cypress/.tmp/<run-type>/<YYYYMMDD-HHMMSS>/
 *     logs/<step>.log
 *     results.json
 *     results.xml
 *     summary.tsv
 *     summary.md
 *
 * Progress lines go to stderr only (`logNote`) so piped / Yarn stdout is not garbled.
 */
import fs from 'node:fs'
import path from 'node:path'
import { cypressTestResultsDir, harnessTmpRoot } from './cypress-paths.mjs'

/** Same pattern as smart-order-router/scripts/run-all.mjs (local time). */
export function formatTimestampLocal() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
}

/** Human-facing harness progress on stderr (not mixed into step log files). */
export function logNote(msg) {
  process.stderr.write(`${msg}\n`)
}

export function stepStatus(exitCode) {
  if (exitCode === 0) return 'PASS'
  if (exitCode === 3) return 'SKIPPED'
  return 'FAIL'
}

/**
 * @param {string} runType e.g. `wallet-e2e`
 * @param {string} [timestamp] defaults to now
 */
export function createHarnessRunDir(runType, timestamp = formatTimestampLocal()) {
  const resultsDir = path.join(harnessTmpRoot, runType)
  const runDir = path.join(resultsDir, timestamp)
  const logDir = path.join(runDir, 'logs')
  const summaryTsv = path.join(runDir, 'summary.tsv')
  const summaryMd = path.join(runDir, 'summary.md')
  const resultsJson = path.join(runDir, 'results.json')
  const resultsXml = path.join(runDir, 'results.xml')
  const lockFile = path.join(resultsDir, '.run.lock')
  fs.mkdirSync(logDir, { recursive: true })
  fs.writeFileSync(summaryTsv, 'step\tstatus\texit_code\tlog\n', 'utf8')
  return {
    resultsDir,
    runDir,
    logDir,
    summaryTsv,
    summaryMd,
    resultsJson,
    resultsXml,
    stableResultsJson: path.join(cypressTestResultsDir, 'results.json'),
    stableResultsXml: path.join(cypressTestResultsDir, 'results.xml'),
    lockFile,
    timestamp,
  }
}

/**
 * @param {string} logDir
 * @param {string} stepName safe filename stem (e.g. `backend`, `cypress`)
 * @returns {{ logPath: string, logStream: import('node:fs').WriteStream }}
 */
export function openStepLog(logDir, stepName) {
  const logPath = path.join(logDir, `${stepName}.log`)
  const logStream = fs.createWriteStream(logPath, { flags: 'w' })
  return { logPath, logStream }
}

/** @param {string} summaryTsv */
export function appendSummaryStep(summaryTsv, step, status, exitCode, logPath) {
  const normalizedLog = String(logPath).replace(/\\/g, '/')
  fs.appendFileSync(summaryTsv, `${step}\t${status}\t${exitCode}\t${normalizedLog}\n`, 'utf8')
}

/**
 * @param {string} summaryTsv
 * @returns {{ pass: number; fail: number; skip: number; total: number }}
 */
export function parseTsvSummary(summaryTsv) {
  const text = fs.readFileSync(summaryTsv, 'utf8')
  const lines = text.trim().split(/\r?\n/).slice(1)
  let pass = 0
  let fail = 0
  let skip = 0
  for (const line of lines) {
    const st = line.split('\t')[1]
    if (st === 'PASS') pass++
    else if (st === 'FAIL') fail++
    else if (st === 'SKIPPED') skip++
  }
  return { pass, fail, skip, total: lines.length }
}

/**
 * @param {string} summaryMd
 * @param {string} summaryTsv
 * @param {string} title
 */
export function writeSummaryMd(summaryMd, summaryTsv, title) {
  const { pass, fail, skip, total } = parseTsvSummary(summaryTsv)
  const rows = fs
    .readFileSync(summaryTsv, 'utf8')
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((line) => {
      const [step, status, exitCode, logPath] = line.split('\t')
      return `| ${step} | ${status} | ${exitCode} | \`${logPath}\` |`
    })
    .join('\n')

  const runDir = path.dirname(summaryMd)
  const resultsJson = path.join(runDir, 'results.json')
  const resultsXml = path.join(runDir, 'results.xml')
  const stableJson = path.join(cypressTestResultsDir, 'results.json')
  const stableXml = path.join(cypressTestResultsDir, 'results.xml')
  const hasRunReports = fs.existsSync(resultsJson) && fs.existsSync(resultsXml)

  const md = `# ${title}

- Total steps: ${total}
- PASS: ${pass}
- FAIL: ${fail}
- SKIPPED: ${skip}

## Test reports (Playwright-shaped)

- Run JSON: \`${resultsJson.replace(/\\/g, '/')}\`${hasRunReports ? '' : ' _(written after Cypress step completes)_'}
- Run JUnit: \`${resultsXml.replace(/\\/g, '/')}\`${hasRunReports ? '' : ' _(written after Cypress step completes)_'}
- Stable JSON: \`${stableJson.replace(/\\/g, '/')}\`
- Stable JUnit: \`${stableXml.replace(/\\/g, '/')}\`

| Step | Status | Exit Code | Log |
| --- | --- | --- | --- |
${rows}
`
  fs.writeFileSync(summaryMd, md, 'utf8')
  return { pass, fail, skip, total }
}

/**
 * @param {string} lockFile
 */
export function acquireRunLock(lockFile) {
  if (fs.existsSync(lockFile)) {
    const existingPid = Number.parseInt(fs.readFileSync(lockFile, 'utf8').trim(), 10)
    if (Number.isFinite(existingPid) && existingPid > 0) {
      try {
        process.kill(existingPid, 0)
        throw new Error(
          `Another Cypress harness run is active (pid=${existingPid}). Stop it first or remove ${lockFile}.`,
        )
      } catch (err) {
        if (err instanceof Error && err.message.includes('Another Cypress harness')) {
          throw err
        }
        /* stale lock — overwrite */
      }
    }
  }
  fs.writeFileSync(lockFile, String(process.pid), 'utf8')
}

/** @param {string} lockFile */
export function releaseRunLock(lockFile) {
  try {
    if (fs.existsSync(lockFile)) {
      const pid = Number.parseInt(fs.readFileSync(lockFile, 'utf8').trim(), 10)
      if (pid === process.pid) {
        fs.unlinkSync(lockFile)
      }
    }
  } catch {
    /* ignore */
  }
}

/**
 * @param {{
 *   runDir: string
 *   summaryTsv: string
 *   summaryMd: string
 *   lockFile?: string
 *   title: string
 *   exitCode: number
 * }} options
 */
export function finalizeHarnessRun({ runDir, summaryTsv, summaryMd, lockFile, title, exitCode }) {
  const { fail } = writeSummaryMd(summaryMd, summaryTsv, title)
  logNote('')
  logNote('Done.')
  logNote(`Output directory: ${runDir}`)
  logNote(`TSV: ${summaryTsv}`)
  logNote(`MD : ${summaryMd}`)
  logNote(`JSON: ${path.join(runDir, 'results.json')}`)
  logNote(`JUnit: ${path.join(runDir, 'results.xml')}`)
  logNote(`Stable reports: ${path.join(cypressTestResultsDir, 'results.json')}`)
  if (lockFile) {
    releaseRunLock(lockFile)
  }
  if (fail > 0 || exitCode !== 0) {
    process.exit(exitCode || 1)
  }
  process.exit(0)
}
