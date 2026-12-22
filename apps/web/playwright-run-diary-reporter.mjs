/**
 * Playwright reporter: finalize `.tmp/playwright/<run-type>/<timestamp>/` diary after tests.
 * Diary is initialized at config load (before webServer) via ensurePlaywrightRunDiaryInitialized().
 */
import fs from 'node:fs'
import path from 'node:path'
import {
  appendDiarySummaryStep,
  ensurePlaywrightRunDiaryInitialized,
  finalizePlaywrightRunDiary,
  inferPlaywrightRunType,
  isPlaywrightRunDiaryEnabled,
  logDiaryNote,
  resolveDiaryStepLogPath,
  stepStatus,
} from './playwright/run-diary.cjs'

export default class PlaywrightRunDiaryReporter {
  constructor() {
    /** @type {string | null} */
    this._runDir = process.env.PLAYWRIGHT_RUN_DIR?.trim() || null
    /** @type {ReturnType<typeof ensurePlaywrightRunDiaryInitialized> | null} */
    this._diary = null
    /** @type {import('@playwright/test/reporter').Suite | null} */
    this._rootSuite = null
  }

  /** @param {import('@playwright/test/reporter').Suite} suiteOrConfig @param {import('@playwright/test/reporter').Suite} [maybeSuite] */
  onBegin(suiteOrConfig, maybeSuite) {
    if (!isPlaywrightRunDiaryEnabled()) {
      return
    }
    this._diary = ensurePlaywrightRunDiaryInitialized()
    this._runDir = this._diary?.runDir ?? null
    // Playwright 1.49 calls onBegin(rootSuite) with a single argument (not config, suite).
    this._rootSuite = maybeSuite ?? suiteOrConfig
  }

  /** @param {import('@playwright/test/reporter').FullResult} result */
  onEnd(result) {
    if (!isPlaywrightRunDiaryEnabled() || !this._diary) {
      return
    }

    const { summaryTsv, logDir } = this._diary

    /** @param {import('@playwright/test/reporter').Suite} rootSuite */
    const writeSpecDiaryRows = (rootSuite) => {
      if (typeof rootSuite.allTests !== 'function') {
        return
      }
      /** @type {Map<string, { title: string, tests: import('@playwright/test/reporter').TestCase[] }>} */
      const byFile = new Map()
      for (const test of rootSuite.allTests()) {
        const file = test.location.file
        const entry = byFile.get(file)
        if (entry) {
          entry.tests.push(test)
        } else {
          byFile.set(file, {
            title: test.parent?.title ?? path.basename(file),
            tests: [test],
          })
        }
      }

      for (const [file, { title, tests }] of byFile) {
        const testResults = tests.flatMap((t) => t.results ?? [])
        const failed = testResults.some((r) => r.status === 'failed' || r.status === 'timedOut')
        const skipped = testResults.length > 0 && testResults.every((r) => r.status === 'skipped')
        const status = skipped ? 'SKIPPED' : failed ? 'FAIL' : 'PASS'
        const exitCode = status === 'PASS' ? 0 : status === 'SKIPPED' ? 3 : 1
        const safeName = file.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^.*[\\/]/, '')
        const logPath = resolveDiaryStepLogPath(logDir, `spec-${safeName}`)
        const tracesDir = path.join(this._runDir ?? '', 'traces')
        const traceFiles =
          this._runDir && fs.existsSync(tracesDir)
            ? fs
                .readdirSync(tracesDir)
                .filter((name) => name.includes(path.basename(file).replace(/\.e2e\.test\.ts$/, '')))
            : []
        const lines = [
          `file: ${file}`,
          `title: ${title}`,
          `status: ${status}`,
          `duration_ms: ${testResults.reduce((acc, r) => acc + (r.duration ?? 0), 0)}`,
          `tests: ${tests.length}`,
        ]
        if (traceFiles.length > 0) {
          lines.push(`trace_snapshots: ${traceFiles.map((f) => path.join(tracesDir, f).replace(/\\/g, '/')).join(', ')}`)
        }
        const amplitudeEventsPath =
          this._runDir && fs.existsSync(path.join(tracesDir, 'amplitude-events.jsonl'))
            ? path.join(tracesDir, 'amplitude-events.jsonl').replace(/\\/g, '/')
            : null
        if (amplitudeEventsPath) {
          lines.push(`amplitude_events: ${amplitudeEventsPath}`)
          try {
            const ampLines = fs
              .readFileSync(path.join(tracesDir, 'amplitude-events.jsonl'), 'utf8')
              .split(/\r?\n/)
              .map((l) => l.trim())
              .filter(Boolean)
            const recentTypes = []
            for (const line of ampLines.slice(-20)) {
              try {
                const row = JSON.parse(line)
                if (typeof row.event_type === 'string') {
                  recentTypes.push(row.event_type)
                }
              } catch {
                // skip
              }
            }
            if (recentTypes.length > 0) {
              lines.push(`amplitude_recent_types: ${recentTypes.join(', ')}`)
            }
            const ingestCount = fs.existsSync(tracesDir)
              ? fs
                  .readdirSync(tracesDir)
                  .filter((n) => n.startsWith('backend-request-') && n.endsWith('.json'))
                  .filter((n) => {
                    try {
                      const snap = JSON.parse(fs.readFileSync(path.join(tracesDir, n), 'utf8'))
                      return (snap.issues || []).some((i) => i && i.code === 'AMPLITUDE_PROXY_INGEST')
                    } catch {
                      return false
                    }
                  }).length
              : 0
            if (ingestCount > 0) {
              lines.push(`amplitude_proxy_ingest_snapshots: ${ingestCount}`)
            }
          } catch {
            // best-effort summary only
          }
        }
        const toastRelated = (this._runDir && fs.existsSync(tracesDir)
          ? fs
              .readdirSync(tracesDir)
              .filter(
                (name) =>
                  /toast|swapped|SWAP_CONFIRMED_TOAST|amplitude/i.test(name) &&
                  name !== 'amplitude-events.jsonl',
              )
          : []
        ).map((f) => path.join(tracesDir, f).replace(/\\/g, '/'))
        if (toastRelated.length > 0) {
          lines.push(`toast_amplitude_snapshots: ${toastRelated.join(', ')}`)
        }
        for (const r of testResults) {
          if (r.error?.message) {
            lines.push('', 'error:', r.error.message)
          }
        }
        fs.writeFileSync(logPath, `${lines.join('\n')}\n`, 'utf8')
        appendDiarySummaryStep(summaryTsv, `spec:${path.basename(file)}`, status, exitCode, logPath)
      }
    }

    try {
      if (this._rootSuite) {
        writeSpecDiaryRows(this._rootSuite)
      } else {
        logDiaryNote('[playwright-run-diary] Missing root suite from onBegin; skipping per-spec diary rows.')
      }

      const runExit = result.status === 'passed' ? 0 : result.status === 'interrupted' ? 130 : 1
      appendDiarySummaryStep(
        summaryTsv,
        'playwright-run',
        stepStatus(runExit),
        runExit,
        resolveDiaryStepLogPath(logDir, 'playwright-run'),
      )
      fs.writeFileSync(
        resolveDiaryStepLogPath(logDir, 'playwright-run'),
        `status=${result.status}\nexit=${runExit}\n`,
        'utf8',
      )
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      logDiaryNote(`[playwright-run-diary] Failed while writing spec diary rows: ${message}`)
    } finally {
      try {
        finalizePlaywrightRunDiary({
          ...this._diary,
          title: `Playwright E2E Run (${this._diary.runType ?? inferPlaywrightRunType()})`,
          runStatus: result.status,
        })
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        logDiaryNote(`[playwright-run-diary] Failed to finalize run diary: ${message}`)
      }
    }
  }
}
