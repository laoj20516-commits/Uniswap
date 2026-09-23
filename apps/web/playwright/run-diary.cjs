/**
 * Playwright E2E run diary — same layout as `packages/smart-order-router/.tmp`:
 *
 *   apps/web/.tmp/playwright/<run-type>/<YYYYMMDD-HHMMSS>/
 *     logs/anvil.log | backend.log | frontend.log | …
 *     results.json / results.xml   (copy from test-results/)
 *     summary.tsv
 *     summary.md
 *     run-meta.json
 *
 * Disable: `PLAYWRIGHT_RUN_DIARY=0`
 * Override root: `PLAYWRIGHT_RUN_DIARY_TMP`
 *
 * CJS so `playwright.config.ts` can require at config load without Playwright's .mjs transform.
 */
'use strict'

const fs = require('node:fs')
const path = require('node:path')

const appsWebRoot = path.resolve(__dirname, '..')
const monorepoRoot = path.resolve(appsWebRoot, '..', '..')
const runDiaryPathUtil = require(path.join(monorepoRoot, 'packages/utilities/src/e2e/runDiaryPath.cjs'))

/** @returns {boolean} */
function isPlaywrightRunDiaryEnabled() {
  const raw = process.env.PLAYWRIGHT_RUN_DIARY?.trim().toLowerCase()
  return raw !== '0' && raw !== 'false' && raw !== 'no'
}

/** Same pattern as smart-order-router/scripts/run-all.mjs (local time). */
function formatTimestampLocal() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
}

/** Human-facing diary progress on stderr (not mixed into step log files). */
function logDiaryNote(msg) {
  process.stderr.write(`${msg}\n`)
}

function stepStatus(exitCode) {
  if (exitCode === 0) return 'PASS'
  if (exitCode === 3) return 'SKIPPED'
  return 'FAIL'
}

/** @returns {string} */
function resolvePlaywrightDiaryTmpRoot() {
  const override = process.env.PLAYWRIGHT_RUN_DIARY_TMP?.trim()
  if (override) {
    return path.resolve(appsWebRoot, override)
  }
  return path.join(appsWebRoot, '.tmp', 'playwright')
}

/**
 * Run-type slugs that keep historical diary folders stable (`.tmp/playwright/wallet`, …).
 * Keys are derived slugs; values are the folder names already published in docs.
 */
const RUN_TYPE_SLUG_ALIASES = {
  'wallet-connection': 'wallet',
}

/**
 * Keep historical `.tmp/playwright/wallet` for all `WalletConnection*` splits
 * (`connect`, `disconnect`, `entry`, `switchNetwork.*`, …).
 * @param {string} slug
 * @returns {string}
 */
function applyRunTypeSlugAlias(slug) {
  if (RUN_TYPE_SLUG_ALIASES[slug]) {
    return RUN_TYPE_SLUG_ALIASES[slug]
  }
  if (slug === 'wallet-connection' || slug.startsWith('wallet-connection-')) {
    return 'wallet'
  }
  return slug
}

/**
 * Positional spec filters passed to `playwright test` (paths / globs), ignoring CLI flags.
 * @param {string[]} argv
 * @returns {string[]}
 */
function collectPlaywrightSpecFilterArgs(argv) {
  const testIndex = argv.indexOf('test')
  const candidates = testIndex >= 0 ? argv.slice(testIndex + 1) : []
  return candidates.filter((arg) => {
    if (!arg || arg.startsWith('-')) {
      return false
    }
    return /[\\/]/.test(arg) || /\.test\.ts$/.test(arg)
  })
}

/**
 * `src/pages/Pool/Pool.e2e.test.ts` → `pool`; `src/pages/UniversalSearch.e2e.test.ts` → `universal-search`.
 * @param {string} specArg
 * @returns {string | null}
 */
function toRunTypeSlug(specArg) {
  const normalized = String(specArg).replace(/\\/g, '/').replace(/\/+$/, '')
  const withoutSrc = normalized.replace(/^\.?\/?src\//, '')
  const withoutSuffix = withoutSrc.replace(/\.(e2e\.)?test\.ts$/, '')
  const lastSegment = withoutSuffix
    .split('/')
    .filter((segment) => segment && segment !== '*' && segment !== '**')
    .pop()
  if (!lastSegment) {
    return null
  }
  const slug = lastSegment
    .replace(/[*?]/g, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
  if (!slug) {
    return null
  }
  return applyRunTypeSlugAlias(slug)
}

/**
 * One diary folder per actually-selected spec set (not a catch-all `test`).
 * @param {string[]} argv
 * @returns {string | null}
 */
function inferPlaywrightRunTypeFromSpecArgs(argv) {
  const slugs = Array.from(
    new Set(
      collectPlaywrightSpecFilterArgs(argv)
        .map((arg) => toRunTypeSlug(arg))
        .filter((slug) => Boolean(slug)),
    ),
  ).sort()
  if (slugs.length === 0) {
    return null
  }
  if (slugs.length === 1) {
    return slugs[0]
  }
  const joined = slugs.join('+')
  return joined.length <= 60 ? joined : slugs[0] + '+' + String(slugs.length - 1) + '-more'
}

/** @returns {string} */
function inferPlaywrightRunType() {
  const explicit = process.env.PLAYWRIGHT_RUN_TYPE?.trim()
  if (explicit) {
    return toRunTypeSlug(explicit) ?? 'test'
  }
  const argv = process.argv.join(' ')
  if (process.env.PLAYWRIGHT_PRODUCTION_BUILD === '1' || process.env.PLAYWRIGHT_PRODUCTION_BUILD === 'true') {
    return 'production-smoke'
  }
  if (process.env.PLAYWRIGHT_SKIP_ANVIL === '1' || process.env.PLAYWRIGHT_SKIP_ANVIL === 'true') {
    return 'smoke'
  }
  if (/Swap\.liveBackend/i.test(argv)) {
    return 'live-backend'
  }
  if (/batch2/i.test(argv)) {
    return 'batch2'
  }
  if (/batch3/i.test(argv)) {
    return 'batch3'
  }
  if (/batch4/i.test(argv)) {
    return 'batch4'
  }
  // Spec filters map 1:1 onto the diary folder; only an unfiltered full run stays `test`.
  const fromSpecArgs = inferPlaywrightRunTypeFromSpecArgs(process.argv)
  if (fromSpecArgs) {
    return fromSpecArgs
  }
  if (/WalletConnection/i.test(argv)) {
    return 'wallet'
  }
  if (/UniversalSearch/i.test(argv)) {
    return 'universal-search'
  }
  return 'test'
}
/**
 * @param {string} [runType]
 * @param {string} [timestamp]
 */
function createPlaywrightRunDiaryDir(runType = inferPlaywrightRunType(), timestamp = formatTimestampLocal()) {
  const tmpRoot = resolvePlaywrightDiaryTmpRoot()
  const resultsDir = path.join(tmpRoot, runType)
  const runDir = path.join(resultsDir, timestamp)
  const logDir = path.join(runDir, 'logs')
  const summaryTsv = path.join(runDir, 'summary.tsv')
  const summaryMd = path.join(runDir, 'summary.md')
  const resultsJson = path.join(runDir, 'results.json')
  const resultsXml = path.join(runDir, 'results.xml')
  const runMetaJson = path.join(runDir, 'run-meta.json')
  const stableResultsJson = path.join(appsWebRoot, 'test-results', 'results.json')
  const stableResultsXml = path.join(appsWebRoot, 'test-results', 'results.xml')

  fs.mkdirSync(logDir, { recursive: true })
  fs.writeFileSync(summaryTsv, 'step\tstatus\texit_code\tlog\n', 'utf8')

  return {
    tmpRoot,
    resultsDir,
    runDir,
    logDir,
    summaryTsv,
    summaryMd,
    resultsJson,
    resultsXml,
    runMetaJson,
    stableResultsJson,
    stableResultsXml,
    runType,
    timestamp,
  }
}

/** @param {string} summaryTsv @param {string} step @param {string} status @param {number} exitCode @param {string} logPath */
function appendDiarySummaryStep(summaryTsv, step, status, exitCode, logPath) {
  const normalizedLog = String(logPath).replace(/\\/g, '/')
  fs.appendFileSync(summaryTsv, `${step}\t${status}\t${exitCode}\t${normalizedLog}\n`, 'utf8')
}

/** @param {string} summaryTsv */
function parseDiaryTsvSummary(summaryTsv) {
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
 * @param {string} logDir
 * @param {string} stepName
 */
function resolveDiaryStepLogPath(logDir, stepName) {
  return path.join(logDir, `${stepName}.log`)
}

/**
 * @param {{
 *   runDir: string
 *   summaryTsv: string
 *   summaryMd: string
 *   resultsJson: string
 *   resultsXml: string
 *   stableResultsJson: string
 *   stableResultsXml: string
 *   title: string
 *   runStatus: 'passed' | 'failed' | 'timedout' | 'interrupted'
 * }} options
 */
function finalizePlaywrightRunDiary({
  runDir,
  summaryTsv,
  summaryMd,
  resultsJson,
  resultsXml,
  stableResultsJson,
  stableResultsXml,
  title,
  runStatus,
}) {
  for (const [src, dest] of [
    [stableResultsJson, resultsJson],
    [stableResultsXml, resultsXml],
  ]) {
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, dest)
    }
  }

  const { pass, fail, skip, total } = parseDiaryTsvSummary(summaryTsv)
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

  const amplitudeSection = buildAmplitudeSummaryMarkdown(runDir)

  const md = `# ${title}

- Run status: **${runStatus}**
- Total steps: ${total}
- PASS: ${pass}
- FAIL: ${fail}
- SKIPPED: ${skip}

## E2E trace snapshots (failures)

When a spec fails, in-app \`tracing/trace\` spans and \`recordE2eIssue\` events are written to \`traces/*.json\` under this directory (see \`src/tracing/e2eTraceCollector.ts\`). Multi-process backends also write \`backend-request-*.json\` with \`processRole\` / \`listenPort\` (full-backend :4000, rpc-stub :4001, connect-rpc-stub :4002, quote/graphql stubs).

${amplitudeSection}
## Test reports

- Run JSON: \`${resultsJson.replace(/\\/g, '/')}\`
- Run JUnit: \`${resultsXml.replace(/\\/g, '/')}\`
- Stable JSON: \`${stableResultsJson.replace(/\\/g, '/')}\`
- Stable JUnit: \`${stableResultsXml.replace(/\\/g, '/')}\`

| Step | Status | Exit Code | Log |
| --- | --- | --- | --- |
${rows}
`
  fs.writeFileSync(summaryMd, md, 'utf8')

  logDiaryNote('')
  logDiaryNote('Playwright run diary written.')
  logDiaryNote(`Output directory: ${runDir}`)
  logDiaryNote(`TSV: ${summaryTsv}`)
  logDiaryNote(`MD : ${summaryMd}`)

  return { pass, fail, skip, total }
}

/**
 * Amplitude 2A diary: harness jsonl and/or backend AMPLITUDE_PROXY_INGEST markers.
 * @param {string} runDir
 */
function buildAmplitudeSummaryMarkdown(runDir) {
  const tracesDir = path.join(runDir, 'traces')
  const jsonlPath = path.join(tracesDir, 'amplitude-events.jsonl')
  const lines = ['## Amplitude events (2A local diary)', '']
  let hasContent = false

  if (fs.existsSync(jsonlPath)) {
    hasContent = true
    try {
      const rawLines = fs
        .readFileSync(jsonlPath, 'utf8')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
      const counts = new Map()
      const recent = []
      for (const line of rawLines) {
        try {
          const row = JSON.parse(line)
          if (typeof row.event_type === 'string') {
            counts.set(row.event_type, (counts.get(row.event_type) || 0) + 1)
            recent.push(row.event_type)
          }
        } catch {
          // skip
        }
      }
      const top = [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([t, n]) => `- \`${t}\` × ${n}`)
        .join('\n')
      lines.push(`- Harness jsonl: \`${jsonlPath.replace(/\\/g, '/')}\` (${rawLines.length} event(s))`)
      if (top) {
        lines.push('', '### Event type counts', '', top)
      }
      if (recent.length > 0) {
        lines.push('', `Recent types: ${recent.slice(-16).join(', ')}`)
      }
      lines.push('')
    } catch (err) {
      lines.push(`- Harness jsonl present but unreadable: ${err instanceof Error ? err.message : String(err)}`, '')
    }
  } else {
    lines.push('- Harness jsonl: _(none — events may have hit `/v1/amplitude-proxy` only)_', '')
  }

  if (fs.existsSync(tracesDir)) {
    const ingestFiles = fs
      .readdirSync(tracesDir)
      .filter((name) => name.startsWith('backend-request-') && name.endsWith('.json'))
      .filter((name) => {
        try {
          const snap = JSON.parse(fs.readFileSync(path.join(tracesDir, name), 'utf8'))
          return (snap.issues || []).some((i) => i && i.code === 'AMPLITUDE_PROXY_INGEST')
        } catch {
          return false
        }
      })
    if (ingestFiles.length > 0) {
      hasContent = true
      lines.push(`- Backend \`AMPLITUDE_PROXY_INGEST\`: ${ingestFiles.length} snapshot(s)`)
      lines.push('')
    }
  }

  if (!hasContent) {
    lines.push('_No Amplitude diary markers in this run._', '')
  }

  return `${lines.join('\n')}\n`
}

/** @param {string} runDir */
function resolveDiaryHandlesFromRunDir(runDir) {
  const runType = path.basename(path.dirname(runDir))
  return {
    runDir,
    logDir: path.join(runDir, 'logs'),
    summaryTsv: path.join(runDir, 'summary.tsv'),
    summaryMd: path.join(runDir, 'summary.md'),
    resultsJson: path.join(runDir, 'results.json'),
    resultsXml: path.join(runDir, 'results.xml'),
    runMetaJson: path.join(runDir, 'run-meta.json'),
    stableResultsJson: path.join(appsWebRoot, 'test-results', 'results.json'),
    stableResultsXml: path.join(appsWebRoot, 'test-results', 'results.xml'),
    runType,
  }
}

function writePlaywrightRunDiaryRunMeta(diary) {
  fs.writeFileSync(
    diary.runMetaJson,
    JSON.stringify(
      {
        runType: diary.runType,
        timestamp: diary.timestamp,
        ci: process.env.CI === 'true',
        skipAnvil: process.env.PLAYWRIGHT_SKIP_ANVIL === '1',
        skipBackend: process.env.PLAYWRIGHT_SKIP_BACKEND === '1',
        skipWebServer: process.env.PLAYWRIGHT_SKIP_WEB_SERVER === '1',
        productionBuild: process.env.PLAYWRIGHT_PRODUCTION_BUILD === '1',
        argv: process.argv.slice(2),
      },
      null,
      2,
    ),
    'utf8',
  )
}

function appendPlaywrightRunDiaryStackSkipRows(diary) {
  const stackSteps = [
    ['stack-anvil', 'anvil.log', process.env.PLAYWRIGHT_SKIP_ANVIL === '1' || process.env.PLAYWRIGHT_SKIP_ANVIL === 'true'],
    ['stack-backend', 'backend.log', process.env.PLAYWRIGHT_SKIP_BACKEND === '1' || process.env.PLAYWRIGHT_SKIP_BACKEND === 'true'],
    ['stack-frontend', 'frontend.log', process.env.PLAYWRIGHT_SKIP_WEB_SERVER === '1' || process.env.PLAYWRIGHT_SKIP_WEB_SERVER === 'true'],
  ]
  for (const [step, liveLogName, skipped] of stackSteps) {
    if (!skipped) {
      continue
    }
    appendDiarySummaryStep(diary.summaryTsv, step, 'REUSED', 0, resolveDiaryStepLogPath(diary.logDir, step))
    const liveLogPath = path.join(diary.logDir, liveLogName)
    fs.writeFileSync(
      resolveDiaryStepLogPath(diary.logDir, step),
      [
        'Warm stack reuse — Playwright did not spawn this webServer.',
        `Live ${step.replace('stack-', '')} stdout/stderr continue into: ${liveLogPath}`,
        '(manual playwright:e2e:stack mirrors each line via .current-run-dir pointer)',
        '',
      ].join('\n'),
      'utf8',
    )
  }
}

/** @param {string} runDir */
function writePlaywrightRunDiaryPointer(runDir) {
  runDiaryPathUtil.writePlaywrightRunDiaryPointer(runDir, monorepoRoot)
}

/**
 * Resolve the active run diary directory for webServer wrappers when env is not inherited.
 * @returns {string | null}
 */
function resolvePlaywrightRunDiaryRunDirFromPointer() {
  return runDiaryPathUtil.readPlaywrightRunDirFromPointer(monorepoRoot)
}

/**
 * Initialize diary once per Playwright run. Must run at config load (before webServer plugin setup)
 * so stack logs mirror into `logs/*.log`. Idempotent for reporter onBegin / globalSetup.
 *
 * Warm-stack reuse (`PLAYWRIGHT_REUSE_SERVERS` / `PLAYWRIGHT_SKIP_*=1`): **fail-closed** —
 * reuse Terminal 1's stack diary only (env and/or `.current-run-dir`). Never create a second
 * diary or steal the pointer (avoids split: backend sticky RUN_DIR → A, reporter → B).
 * @returns {ReturnType<typeof createPlaywrightRunDiaryDir> | null}
 */
function ensurePlaywrightRunDiaryInitialized() {
  if (!isPlaywrightRunDiaryEnabled()) {
    return null
  }

  const reuseWarmStack = runDiaryPathUtil.isPlaywrightWarmStackReuseEnv(process.env)

  if (reuseWarmStack) {
    const resolved = runDiaryPathUtil.resolvePlaywrightRunDiaryRunDirForReuse(process.env, monorepoRoot)
    if (!resolved) {
      const msg =
        'Warm-stack Playwright reuse requires a stack run diary. Start Terminal 1 with `yarn playwright:e2e:stack` (sets PLAYWRIGHT_RUN_DIR + .current-run-dir), then run tests via `playwright:test` / `playwright:test:reuse-stack`. Creating a second diary would split backend traces from the reporter.'
      logDiaryNote(msg)
      throw new Error(msg)
    }
    if (resolved.ignoredStaleEnv) {
      logDiaryNote(
        `Reattaching run diary from ${resolved.ignoredStaleEnv} → sticky backend session ${resolved.runDir}`,
      )
    }
    process.env.PLAYWRIGHT_RUN_DIR = resolved.runDir
    writePlaywrightRunDiaryPointer(resolved.runDir)
    logDiaryNote(`Reusing warm-stack Playwright run diary: ${resolved.runDir}`)
    return resolveDiaryHandlesFromRunDir(resolved.runDir)
  }

  // Local default reuses Anvil/backend/frontend (`reuseExistingServer`) without SKIP_* flags.
  // When a live stack diary already exists, attach to it — never create a second run dir that
  // would leave a sticky-bound backend writing elsewhere until pointer-wins kicks in.
  try {
    const { shouldReusePlaywrightE2eServers } = require('./playwright-e2e-reuse.cjs')
    if (shouldReusePlaywrightE2eServers()) {
      const resolved = runDiaryPathUtil.resolvePlaywrightRunDiaryRunDirForReuse(process.env, monorepoRoot)
      if (resolved) {
        if (resolved.ignoredStaleEnv) {
          logDiaryNote(
            `Reattaching run diary from ${resolved.ignoredStaleEnv} → sticky backend session ${resolved.runDir}`,
          )
        }
        process.env.PLAYWRIGHT_RUN_DIR = resolved.runDir
        writePlaywrightRunDiaryPointer(resolved.runDir)
        logDiaryNote(`Reusing Playwright run diary (local server reuse): ${resolved.runDir}`)
        return resolveDiaryHandlesFromRunDir(resolved.runDir)
      }
    }
  } catch (err) {
    logDiaryNote(
      `Local reuse diary attach skipped: ${err instanceof Error ? err.message : String(err)}`,
    )
  }

  const existingRunDir = process.env.PLAYWRIGHT_RUN_DIR?.trim()
  if (existingRunDir && fs.existsSync(existingRunDir)) {
    writePlaywrightRunDiaryPointer(existingRunDir)
    return resolveDiaryHandlesFromRunDir(existingRunDir)
  }

  const diary = createPlaywrightRunDiaryDir()
  process.env.PLAYWRIGHT_RUN_DIR = diary.runDir
  writePlaywrightRunDiaryRunMeta(diary)
  appendPlaywrightRunDiaryStackSkipRows(diary)
  writePlaywrightRunDiaryPointer(diary.runDir)
  logDiaryNote(`Playwright run diary: ${diary.runDir}`)
  return diary
}

/**
 * Terminal 1 `playwright:e2e:stack` only: mint a **new** timestamped diary and update
 * `.current-run-dir`. Never attach to a stale pointer / inherited `PLAYWRIGHT_RUN_DIR` —
 * that left restarted stacks writing into an old session (e.g. 20260801-185758).
 *
 * Terminal 2 warm reuse must keep using {@link ensurePlaywrightRunDiaryInitialized}.
 * @returns {ReturnType<typeof createPlaywrightRunDiaryDir> | null}
 */
function initializeFreshPlaywrightStackRunDiary() {
  if (!isPlaywrightRunDiaryEnabled()) {
    return null
  }
  // Drop inherited sticky env so create path cannot short-circuit on a previous session.
  delete process.env.PLAYWRIGHT_RUN_DIR
  const diary = createPlaywrightRunDiaryDir()
  process.env.PLAYWRIGHT_RUN_DIR = diary.runDir
  writePlaywrightRunDiaryRunMeta(diary)
  appendPlaywrightRunDiaryStackSkipRows(diary)
  writePlaywrightRunDiaryPointer(diary.runDir)
  logDiaryNote(`Playwright stack run diary (fresh session): ${diary.runDir}`)
  return diary
}

/** @deprecated Use ensurePlaywrightRunDiaryInitialized */
function initPlaywrightRunDiaryFromGlobalSetup() {
  return ensurePlaywrightRunDiaryInitialized()
}

module.exports = {
  isPlaywrightRunDiaryEnabled,
  formatTimestampLocal,
  logDiaryNote,
  stepStatus,
  resolvePlaywrightDiaryTmpRoot,
  inferPlaywrightRunType,
  inferPlaywrightRunTypeFromSpecArgs,
  toRunTypeSlug,
  collectPlaywrightSpecFilterArgs,
  createPlaywrightRunDiaryDir,
  appendDiarySummaryStep,
  parseDiaryTsvSummary,
  resolveDiaryStepLogPath,
  finalizePlaywrightRunDiary,
  resolvePlaywrightRunDiaryRunDirFromPointer,
  ensurePlaywrightRunDiaryInitialized,
  initializeFreshPlaywrightStackRunDiary,
  initPlaywrightRunDiaryFromGlobalSetup,
}
