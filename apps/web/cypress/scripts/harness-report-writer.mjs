/**
 * Playwright-shaped JSON + JUnit reports for Cypress harness runs.
 *
 * Stable CI paths (Playwright parity):
 *   apps/web/test-results/cypress/results.json
 *   apps/web/test-results/cypress/results.xml
 *
 * Per harness run (when `CYPRESS_HARNESS_RESULTS_DIR` is set):
 *   cypress/.tmp/<run-type>/<timestamp>/results.{json,xml}
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { appsWebRoot, cypressTestResultsDir } from './cypress-paths.mjs'

/** @typedef {import('cypress').CypressRunResult} CypressRunResult */

const CYPRESS_CONFIG_FILE = path.join(appsWebRoot, 'cypress.config.ts')
const CYPRESS_ROOT_DIR = path.join(appsWebRoot, 'cypress')

/**
 * @returns {{ jsonPaths: string[]; xmlPaths: string[] }}
 */
export function resolveHarnessReportPaths() {
  const stableJson = path.join(cypressTestResultsDir, 'results.json')
  const stableXml = path.join(cypressTestResultsDir, 'results.xml')
  const harnessDir = process.env.CYPRESS_HARNESS_RESULTS_DIR?.trim()
  if (harnessDir) {
    return {
      jsonPaths: [path.join(harnessDir, 'results.json'), stableJson],
      xmlPaths: [path.join(harnessDir, 'results.xml'), stableXml],
    }
  }
  return { jsonPaths: [stableJson], xmlPaths: [stableXml] }
}

/** @param {string} input */
function hashSpecId(input) {
  return crypto.createHash('sha256').update(input).digest('hex').slice(0, 40)
}

/** @param {string} value */
function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Normalize spec path for Playwright-like report fields (forward slashes, strip leading cypress/).
 * @param {string} relativeSpec
 */
function normalizeSpecPath(relativeSpec) {
  const normalized = relativeSpec.replace(/\\/g, '/')
  return normalized.startsWith('cypress/') ? normalized.slice('cypress/'.length) : normalized
}

/**
 * @param {string} state
 * @returns {'passed' | 'failed' | 'skipped' | 'pending'}
 */
function mapAttemptStatus(state) {
  if (state === 'passed') return 'passed'
  if (state === 'failed') return 'failed'
  if (state === 'pending') return 'pending'
  return 'skipped'
}

/**
 * @param {import('cypress').TestResult} test
 */
function resolveTestDurationMs(test) {
  const attempts = test.attempts ?? []
  for (let i = attempts.length - 1; i >= 0; i--) {
    const attempt = attempts[i]
    if (typeof attempt?.wallClockDuration === 'number') {
      return attempt.wallClockDuration
    }
    if (typeof attempt?.duration === 'number') {
      return attempt.duration
    }
  }
  return 0
}

/**
 * @param {import('cypress').TestResult} test
 * @param {string} specFile
 * @param {string} projectName
 * @param {number} defaultTimeoutMs
 */
function buildPlaywrightSpec(test, specFile, projectName, defaultTimeoutMs) {
  const testTitle = test.title[test.title.length - 1] ?? 'unknown'
  const status = mapAttemptStatus(test.state)
  const ok = status === 'passed'
  const duration = resolveTestDurationMs(test)
  const retry = Math.max(0, (test.attempts?.length ?? 1) - 1)

  return {
    title: testTitle,
    ok,
    tags: [],
    tests: [
      {
        timeout: defaultTimeoutMs,
        annotations: [],
        expectedStatus: status === 'skipped' || status === 'pending' ? 'skipped' : 'passed',
        projectId: projectName,
        projectName,
        results: [
          {
            workerIndex: 0,
            status,
            duration,
            errors: test.displayError ? [{ message: test.displayError }] : [],
            stdout: [],
            stderr: [],
            retry,
            startTime: undefined,
            attachments: [],
          },
        ],
        status: ok ? 'expected' : status === 'skipped' || status === 'pending' ? 'skipped' : 'unexpected',
      },
    ],
    id: hashSpecId(`${specFile}:${test.title.join(' › ')}`),
    file: specFile,
    line: 0,
    column: 0,
  }
}

/**
 * @param {{ title: string; file: string; line: number; column: number; specs: object[]; suites: object[] }} node
 * @param {string[]} titleParts
 * @param {object} spec
 * @param {string} specFile
 */
function insertSpecIntoSuiteTree(node, titleParts, spec, specFile) {
  if (titleParts.length <= 1) {
    node.specs.push(spec)
    return
  }
  const [suiteName, ...rest] = titleParts
  let child = node.suites.find((entry) => entry.title === suiteName)
  if (!child) {
    child = {
      title: suiteName,
      file: specFile,
      line: 0,
      column: 0,
      specs: [],
      suites: [],
    }
    node.suites.push(child)
  }
  insertSpecIntoSuiteTree(child, rest, spec, specFile)
}

/**
 * @param {CypressRunResult} results
 */
export function buildPlaywrightLikeJson(results) {
  const browserName = results.browserName || 'chrome'
  const defaultTimeoutMs = results.config?.defaultCommandTimeout ?? 24_000
  /** @type {object[]} */
  const suites = []

  for (const run of results.runs ?? []) {
    const specFile = normalizeSpecPath(run.spec?.relative ?? run.spec?.name ?? 'unknown.spec.ts')
    const suiteRoot = {
      title: specFile,
      file: specFile,
      column: 0,
      line: 0,
      specs: [],
      suites: [],
    }

    for (const test of run.tests ?? []) {
      const spec = buildPlaywrightSpec(test, specFile, browserName, defaultTimeoutMs)
      insertSpecIntoSuiteTree(suiteRoot, test.title, spec, specFile)
    }

    suites.push(suiteRoot)
  }

  return {
    config: {
      configFile: CYPRESS_CONFIG_FILE,
      rootDir: CYPRESS_ROOT_DIR,
      forbidOnly: false,
      fullyParallel: false,
      globalSetup: null,
      globalTeardown: null,
      globalTimeout: 0,
      grep: {},
      grepInvert: null,
      maxFailures: 0,
      metadata: {
        browserName: results.browserName,
        browserVersion: results.browserVersion,
        cypressVersion: results.cypressVersion,
        harnessResultsDir: process.env.CYPRESS_HARNESS_RESULTS_DIR ?? null,
      },
      preserveOutput: 'always',
      reporter: [
        ['spec', null],
        ['harness-report-writer', { outputFile: path.join(cypressTestResultsDir, 'results.json') }],
      ],
      reportSlowTests: { max: 5, threshold: 15_000 },
      quiet: false,
      projects: [
        {
          outputDir: cypressTestResultsDir,
          repeatEach: 1,
          retries: results.config?.retries?.runMode ?? 0,
          metadata: {},
          id: browserName,
          name: browserName,
          testDir: CYPRESS_ROOT_DIR,
          testIgnore: [],
          testMatch: [results.config?.e2e?.specPattern ?? 'cypress/e2e/**/*.test.ts'],
          timeout: defaultTimeoutMs,
        },
      ],
      shard: null,
      updateSnapshots: 'missing',
      version: results.cypressVersion,
      workers: 1,
      webServer: null,
    },
    suites,
    errors: [],
    stats: {
      startTime: results.startedTestsAt,
      duration: results.totalDuration,
      expected: results.totalPassed,
      skipped: results.totalSkipped + results.totalPending,
      unexpected: results.totalFailed,
      flaky: 0,
    },
  }
}

/**
 * @param {CypressRunResult} results
 */
export function buildJunitXml(results) {
  const browserName = escapeXml(results.browserName || 'chrome')
  const totalTests = results.totalTests ?? 0
  const failures = results.totalFailed ?? 0
  const skipped = (results.totalSkipped ?? 0) + (results.totalPending ?? 0)
  const errors = 0
  const totalSeconds = ((results.totalDuration ?? 0) / 1000).toFixed(5)

  const lines = [
    `<testsuites id="" name="" tests="${totalTests}" failures="${failures}" skipped="${skipped}" errors="${errors}" time="${totalSeconds}">`,
  ]

  for (const run of results.runs ?? []) {
    const specFile = normalizeSpecPath(run.spec?.relative ?? run.spec?.name ?? 'unknown.spec.ts')
    const suiteName = escapeXml(specFile.replace(/\//g, '\\'))
    const suiteTests = run.stats?.tests ?? run.tests?.length ?? 0
    const suiteFailures = run.stats?.failures ?? 0
    const suiteSkipped = (run.stats?.skipped ?? 0) + (run.stats?.pending ?? 0)
    const suiteErrors = 0
    const suiteSeconds = ((run.stats?.duration ?? 0) / 1000).toFixed(3)
    const timestamp = run.stats?.startedAt ?? results.startedTestsAt ?? new Date().toISOString()

    lines.push(
      `<testsuite name="${suiteName}" timestamp="${escapeXml(timestamp)}" hostname="${browserName}" tests="${suiteTests}" failures="${suiteFailures}" skipped="${suiteSkipped}" time="${suiteSeconds}" errors="${suiteErrors}">`,
    )

    for (const test of run.tests ?? []) {
      const caseName = escapeXml(test.title.join(' › '))
      const className = escapeXml(specFile.replace(/\//g, '\\'))
      const caseSeconds = (resolveTestDurationMs(test) / 1000).toFixed(3)
      lines.push(
        `<testcase name="${caseName}" classname="${className}" time="${caseSeconds}">`,
      )
      if (test.state === 'failed') {
        const message = escapeXml((test.displayError ?? 'Test failed').split('\n')[0] ?? 'Test failed')
        lines.push(`<failure message="${message}">${escapeXml(test.displayError ?? 'Test failed')}</failure>`)
      } else if (test.state === 'pending' || test.state === 'skipped') {
        lines.push('<skipped/>')
      }
      lines.push('</testcase>')
    }

    lines.push('</testsuite>')
  }

  lines.push('</testsuites>')
  return `${lines.join('\n')}\n`
}

/**
 * @param {string} filePath
 * @param {string} contents
 */
function writeReportFile(filePath, contents) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, contents, 'utf8')
}

/**
 * @param {CypressRunResult | undefined | null} results
 */
export function writeHarnessReports(results) {
  if (!results) {
    return null
  }

  const json = buildPlaywrightLikeJson(results)
  const xml = buildJunitXml(results)
  const jsonText = `${JSON.stringify(json, null, 2)}\n`
  const { jsonPaths, xmlPaths } = resolveHarnessReportPaths()

  for (const filePath of jsonPaths) {
    writeReportFile(filePath, jsonText)
  }
  for (const filePath of xmlPaths) {
    writeReportFile(filePath, xml)
  }

  return {
    jsonPaths,
    xmlPaths,
    stats: json.stats,
  }
}
