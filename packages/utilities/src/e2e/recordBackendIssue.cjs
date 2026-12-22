const { buildE2eTraceIngestSummary } = require('./buildSummary.cjs')
const { isPlaywrightE2eRuntime, resolvePlaywrightRunDiaryTracesDir } = require('./runDiaryPath.cjs')

/**
 * @param {{
 *   severity: 'warn' | 'error'
 *   code: string
 *   message: string
 *   requestId: string
 *   correlationId?: string
 *   method?: string
 *   url?: string
 *   statusCode?: number
 *   context?: Record<string, unknown>
 * }} input
 * @returns {string | null}
 */
function recordE2eBackendIssue(input) {
  if (!isPlaywrightE2eRuntime()) {
    return null
  }
  const tracesDir = resolvePlaywrightRunDiaryTracesDir()
  if (!tracesDir) {
    return null
  }
  const fs = require('node:fs')
  const path = require('node:path')
  fs.mkdirSync(tracesDir, { recursive: true })

  const recordedAt = Date.now()
  const issue = {
    severity: input.severity,
    code: input.code,
    message: input.message,
    recordedAt,
    path: input.url || '(backend)',
    href: input.url || '(backend)',
    source: 'backend',
    requestId: input.requestId,
    ...(input.correlationId ? { correlationId: input.correlationId } : {}),
    context: {
      ...(input.context ?? {}),
      requestId: input.requestId,
      ...(input.correlationId ? { correlationId: input.correlationId } : {}),
      ...(input.method ? { method: input.method } : {}),
      ...(input.url ? { url: input.url } : {}),
      ...(input.statusCode != null ? { statusCode: input.statusCode } : {}),
    },
  }

  const snapshot = {
    timestamp: recordedAt,
    path: input.url || '(backend)',
    href: input.url || '(backend)',
    gitCommitHash: process.env.GIT_COMMIT_HASH || process.env.REACT_APP_GIT_COMMIT_HASH || null,
    source: 'backend',
    requestId: input.requestId,
    ...(input.correlationId ? { correlationId: input.correlationId } : {}),
    spans: [],
    issues: [issue],
    measures: [],
    summary: buildE2eTraceIngestSummary([], [issue]),
  }

  const safeId = String(input.requestId)
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .slice(0, 80)
  const filePath = path.join(tracesDir, `backend-request-${safeId}.json`)
  fs.writeFileSync(filePath, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8')
  return filePath
}

module.exports = { recordE2eBackendIssue }
